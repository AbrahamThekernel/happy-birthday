use std::env;
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

const DEFAULT_HOST: &str = "127.0.0.1";
const DEFAULT_PORT: u16 = 8080;
const BIRTHDAY_JSON: &str = r#"{"greeting":"Feliz Cumpleaños","nickname":"Anciana","age":20}"#;

struct Response {
    status: u16,
    reason: &'static str,
    content_type: &'static str,
    cache_control: &'static str,
    body: Vec<u8>,
    extra_headers: Vec<(&'static str, &'static str)>,
}

impl Response {
    fn text(status: u16, reason: &'static str, message: &str) -> Self {
        Self {
            status,
            reason,
            content_type: "text/plain; charset=utf-8",
            cache_control: "no-store",
            body: message.as_bytes().to_vec(),
            extra_headers: Vec::new(),
        }
    }
}

fn main() {
    let host = env::var("HOST").unwrap_or_else(|_| DEFAULT_HOST.to_string());
    let port = env::var("PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT);
    let dist_input = PathBuf::from(env::var("DIST_DIR").unwrap_or_else(|_| "dist".to_string()));

    let dist = match fs::canonicalize(&dist_input) {
        Ok(path) if path.is_dir() => path,
        _ => {
            eprintln!(
                "No se encontró la carpeta '{}'. Ejecuta `npm run build` antes de iniciar el servidor.",
                dist_input.display()
            );
            std::process::exit(1);
        }
    };

    if !dist.join("index.html").is_file() {
        eprintln!(
            "Falta '{}'. Ejecuta `npm run build` antes de iniciar el servidor.",
            dist.join("index.html").display()
        );
        std::process::exit(1);
    }

    let listener = match TcpListener::bind((host.as_str(), port)) {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("No se pudo iniciar el servidor en {host}:{port}: {error}");
            std::process::exit(1);
        }
    };

    let address = listener
        .local_addr()
        .map(|addr| addr.to_string())
        .unwrap_or_else(|_| format!("{host}:{port}"));

    println!("✦ Feliz Cumpleaños Anciana — servidor activo en http://{address}");
    println!("  Sirviendo: {}", dist.display());

    let dist = Arc::new(dist);
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let dist = Arc::clone(&dist);
                thread::spawn(move || {
                    if let Err(error) = handle_connection(stream, &dist) {
                        let ignorable = matches!(
                            error.kind(),
                            io::ErrorKind::BrokenPipe
                                | io::ErrorKind::ConnectionReset
                                | io::ErrorKind::ConnectionAborted
                        );
                        if !ignorable {
                            eprintln!("Error atendiendo una conexión: {error}");
                        }
                    }
                });
            }
            Err(error) => eprintln!("Error aceptando una conexión: {error}"),
        }
    }
}

fn handle_connection(mut stream: TcpStream, dist: &Path) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;

    let mut reader = BufReader::new(stream.try_clone()?);

    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }

    // Drenamos las cabeceras con un límite razonable.
    let mut header_lines = 0usize;
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line)?;
        if read == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        header_lines += 1;
        if header_lines > 100 {
            let response = Response::text(
                431,
                "Request Header Fields Too Large",
                "Cabeceras de solicitud demasiado grandes",
            );
            return write_response(&mut stream, &response, false);
        }
    }

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("");
    let version = parts.next().unwrap_or("");

    if method.is_empty() || target.is_empty() || !version.starts_with("HTTP/") {
        let response = Response::text(400, "Bad Request", "Solicitud inválida");
        return write_response(&mut stream, &response, false);
    }

    let head_only = method == "HEAD";
    if method != "GET" && !head_only {
        let mut response = Response::text(405, "Method Not Allowed", "Método no permitido");
        response.extra_headers.push(("Allow", "GET, HEAD"));
        return write_response(&mut stream, &response, false);
    }

    let path_and_query = target.split('#').next().unwrap_or("/");
    let path_only = path_and_query.split('?').next().unwrap_or("/");

    let response = route(path_only, dist);
    write_response(&mut stream, &response, head_only)
}

fn route(raw_path: &str, dist: &Path) -> Response {
    let decoded = match percent_decode(raw_path) {
        Some(path) => path,
        None => return Response::text(400, "Bad Request", "Ruta inválida"),
    };

    if decoded == "/api/birthday" {
        return Response {
            status: 200,
            reason: "OK",
            content_type: "application/json; charset=utf-8",
            cache_control: "no-store",
            body: BIRTHDAY_JSON.as_bytes().to_vec(),
            extra_headers: Vec::new(),
        };
    }

    if decoded.starts_with("/api/") {
        return Response::text(404, "Not Found", "Recurso no encontrado");
    }

    match resolve_asset(dist, &decoded) {
        Some(path) => match fs::read(&path) {
            Ok(body) => {
                let content_type = mime_for(&path);
                let cache_control = if content_type.starts_with("font/") {
                    "public, max-age=86400"
                } else {
                    "no-cache"
                };
                Response {
                    status: 200,
                    reason: "OK",
                    content_type,
                    cache_control,
                    body,
                    extra_headers: Vec::new(),
                }
            }
            Err(_) => Response::text(
                500,
                "Internal Server Error",
                "No se pudo leer el archivo solicitado",
            ),
        },
        None => Response::text(404, "Not Found", "404 — No encontrado"),
    }
}

fn resolve_asset(dist: &Path, request_path: &str) -> Option<PathBuf> {
    let trimmed = request_path.trim_start_matches('/');
    let relative = if trimmed.is_empty() {
        "index.html"
    } else {
        trimmed
    };

    let mut candidate = dist.to_path_buf();
    for component in Path::new(relative).components() {
        match component {
            Component::Normal(part) => {
                let name = part.to_str()?;
                if name.starts_with('.') {
                    return None;
                }
                candidate.push(part);
            }
            Component::CurDir => {}
            _ => return None,
        }
    }

    let canonical = fs::canonicalize(candidate).ok()?;
    if canonical.starts_with(dist) && canonical.is_file() {
        Some(canonical)
    } else {
        None
    }
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut output = Vec::with_capacity(bytes.len());
    let mut index = 0;

    while index < bytes.len() {
        match bytes[index] {
            b'%' => {
                if index + 2 >= bytes.len() {
                    return None;
                }
                let high = (bytes[index + 1] as char).to_digit(16)?;
                let low = (bytes[index + 2] as char).to_digit(16)?;
                let value = ((high << 4) | low) as u8;
                if value == 0 {
                    return None;
                }
                output.push(value);
                index += 3;
            }
            0 => return None,
            byte => {
                output.push(byte);
                index += 1;
            }
        }
    }

    String::from_utf8(output).ok()
}

fn mime_for(path: &Path) -> &'static str {
    let extension = path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase());

    match extension.as_deref() {
        Some("html") | Some("htm") => "text/html; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        Some("txt") | Some("md") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn write_response(stream: &mut TcpStream, response: &Response, head_only: bool) -> io::Result<()> {
    let mut headers = String::with_capacity(256);
    headers.push_str(&format!(
        "HTTP/1.1 {} {}\r\n",
        response.status, response.reason
    ));
    headers.push_str(&format!("Content-Type: {}\r\n", response.content_type));
    headers.push_str(&format!("Content-Length: {}\r\n", response.body.len()));
    headers.push_str(&format!("Cache-Control: {}\r\n", response.cache_control));
    headers.push_str("X-Content-Type-Options: nosniff\r\n");
    headers.push_str("Referrer-Policy: no-referrer\r\n");
    headers.push_str("X-Frame-Options: DENY\r\n");
    for (name, value) in &response.extra_headers {
        headers.push_str(&format!("{name}: {value}\r\n"));
    }
    headers.push_str("Connection: close\r\n\r\n");

    stream.write_all(headers.as_bytes())?;
    if !head_only {
        stream.write_all(&response.body)?;
    }
    stream.flush()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodifica_rutas_con_caracteres_especiales() {
        assert_eq!(
            percent_decode("/api/birthday").as_deref(),
            Some("/api/birthday")
        );
        assert_eq!(
            percent_decode("/feliz%20cumple").as_deref(),
            Some("/feliz cumple")
        );
        assert_eq!(
            percent_decode("/Feliz%20Cumplea%C3%B1os").as_deref(),
            Some("/Feliz Cumpleaños")
        );
    }

    #[test]
    fn rechaza_porcentajes_invalidos() {
        assert_eq!(percent_decode("/%2"), None);
        assert_eq!(percent_decode("/%zz"), None);
        assert_eq!(percent_decode("/%00"), None);
    }

    #[test]
    fn mime_types_basicos() {
        assert_eq!(mime_for(Path::new("x.woff2")), "font/woff2");
        assert_eq!(mime_for(Path::new("x.CSS")), "text/css; charset=utf-8");
        assert_eq!(
            mime_for(Path::new("x.js")),
            "text/javascript; charset=utf-8"
        );
        assert_eq!(mime_for(Path::new("x.webp")), "image/webp");
        assert_eq!(mime_for(Path::new("x.bin")), "application/octet-stream");
    }
}
