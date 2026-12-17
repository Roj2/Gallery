// Only std here, so `npm run test:rust` can test this file without building Tauri.
use std::path::{Path, PathBuf};

const IMAGE_EXTS: &[&str] = &[
    "png", "apng", "jpg", "jpeg", "jfif", "gif", "webp", "bmp", "avif", "svg", "ico", "tif",
    "tiff",
];

pub fn is_image(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(e) => IMAGE_EXTS.contains(&e.to_lowercase().as_str()),
        None => false,
    }
}

pub fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    match std::fs::rename(from, to) {
        Ok(()) => Ok(()),
        Err(_) => {
            std::fs::copy(from, to)?;
            std::fs::remove_file(from)
        }
    }
}

pub fn unique_path(p: &Path) -> PathBuf {
    if !p.exists() {
        return p.to_path_buf();
    }
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = p.extension().and_then(|e| e.to_str());
    let parent = p.parent().unwrap_or_else(|| Path::new("."));
    let mut i = 1;
    loop {
        let name = match ext {
            Some(e) => format!("{stem} ({i}).{e}"),
            None => format!("{stem} ({i})"),
        };
        let cand = parent.join(name);
        if !cand.exists() {
            return cand;
        }
        i += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("gallery-test-{}-{name}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn image_types_ignore_case() {
        assert!(is_image(Path::new("a/photo.JPG")));
        assert!(is_image(Path::new("scan.tiff")));
        assert!(!is_image(Path::new("notes.txt")));
        assert!(!is_image(Path::new("png")));
    }

    #[test]
    fn restoring_never_replaces_a_photo() {
        let dir = temp_dir("unique");
        let photo = dir.join("a.jpg");
        assert_eq!(unique_path(&photo), photo);
        fs::write(&photo, "1").unwrap();
        assert_eq!(unique_path(&photo), dir.join("a (1).jpg"));
        fs::write(dir.join("a (1).jpg"), "2").unwrap();
        assert_eq!(unique_path(&photo), dir.join("a (2).jpg"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn moving_keeps_the_contents() {
        let dir = temp_dir("move");
        let (from, to) = (dir.join("a.jpg"), dir.join("b.jpg"));
        fs::write(&from, "photo").unwrap();
        move_file(&from, &to).unwrap();
        assert!(!from.exists());
        assert_eq!(fs::read_to_string(&to).unwrap(), "photo");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_failed_move_keeps_the_original() {
        let dir = temp_dir("failed-move");
        let from = dir.join("a.jpg");
        fs::write(&from, "photo").unwrap();
        assert!(move_file(&from, &dir.join("missing").join("a.jpg")).is_err());
        assert_eq!(fs::read_to_string(&from).unwrap(), "photo");
        fs::remove_dir_all(dir).unwrap();
    }
}
