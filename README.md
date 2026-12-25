# FileGuard

**Verify file integrity privately, right in your browser.**

FileGuard is a lightweight, zero-upload web application that generates SHA-256 snapshots, verifies file integrity against saved snapshots, and compares text files line by line-running 100% locally inside your browser using the Web Crypto API.

> **Privacy first:** Your files never leave your device. No accounts, No servers, No uploads.

---

## ✨ Features

* **Create Snapshot:** Drag and drop files or an entire folder to compute `SHA-256` hashes locally and save named snapshots in `localStorage`. Export results as JSON or Markdown.
* **Verify Files:** Compare current files against any saved snapshot (or an imported `.json` snapshot file) to instantly detect **Unchanged**, **Modified**, or **Missing** files.
* **Saved Snapshots:** Manage all locally stored snapshots in one clean table—verify, export, import, or delete snapshots anytime.
* **Text File Diff:** Compare two text files side by side with a clean line-by-line diff preview highlighting added and removed lines.
* **Dark Mode Support:** Toggle seamlessly between the warm off-white editorial light theme and dark mode.
* **Zero Dependencies:** Built with pure vanilla HTML, CSS, and ES modules.

---

## 📸 Screenshots

### 1. Create Snapshot

![Create Snapshot](screenshots/create-snapshot.png)

### 2. Verify Files

![Verify Files](screenshots/verify-files.png)

### 3. Saved Snapshots

![Saved Snapshots](screenshots/saved-snapshots.png)

### 4. Text File Diff

![Text File Diff](screenshots/text-file-diff.png)

### 5. About

![About FileGuard](screenshots/about.png)

---

## 🚀 Getting Started

Because FileGuard uses ES modules, run it from a local static server instead of opening `index.html` directly via `file://`.

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/FileGuard.git
cd FileGuard

# 2. Start a local server (pick any one)
python3 -m http.server 8000
# or
npx serve .
```

Then open **`http://localhost:8000`** in your browser.

---

## 🛠️ How It Works

* **Hashing:** Uses the native browser **Web Crypto API** (`crypto.subtle.digest('SHA-256', ...)`) to hash files locally.
* **Storage:** Snapshots are persisted in the browser's `localStorage` and can be exported/imported as `.json` files anytime.
* **Diffing:** Computes line-by-line differences between two text files directly in memory.

---

## 📁 Project Structure

```text
FileGuard/
├── index.html          # Main application shell & 5 views
├── styles.css          # Design system, layout, light/dark themes
├── screenshots/        # FileGuard screenshots
└── ...                 # JS ES modules (hashing, storage, diff, UI)
```

---

## 🔒 Security & Privacy

* **Zero Uploads:** All file reading and hashing happen strictly client-side.
* **No Tracking:** No analytics, cookies, or external backend calls.
* **Open Source:** Inspect the entire codebase anytime on GitHub.

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).