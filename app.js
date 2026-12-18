/* PDF Master — barcha amallar brauzerda bajariladi (pdf-lib + pdf.js) */
(() => {
  "use strict";

  const { PDFDocument } = PDFLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const $ = (id) => document.getElementById(id);
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);

  /* ---------- Telegram Mini App sozlamalari ---------- */
  if (tg) {
    tg.ready();
    tg.expand();
    if (inTelegram) {
      $("envLabel").textContent = "Telegram Mini App";
      try { tg.setHeaderColor("#e53935"); } catch (_) {}
    }
  }

  /* ---------- Yordamchi funksiyalar ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  function setStatus(id, msg, type = "") {
    const el = $(id);
    el.textContent = msg;
    el.className = "status " + type;
  }

  function fmtSize(b) {
    if (b < 1024) return b + " B";
    if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
    return (b / 1048576).toFixed(1) + " MB";
  }

  function download(bytes, filename, mime = "application/pdf") {
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (inTelegram) {
      toast("Yuklanmasa, saytni brauzerda oching ↗");
    }
  }

  const readBuf = (file) => file.arrayBuffer();

  /* ---------- Navigatsiya ---------- */
  const sections = ["home", "tool-img2pdf", "tool-merge", "tool-split", "tool-pdf2txt", "tool-compress"];
  function show(id) {
    sections.forEach((s) => $(s).classList.toggle("hidden", s !== id));
    const isHome = id === "home";
    $("backBtn").classList.toggle("hidden", isHome);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (tg) {
      if (isHome) tg.BackButton.hide(); else tg.BackButton.show();
    }
  }
  document.querySelectorAll(".card").forEach((c) =>
    c.addEventListener("click", () => show("tool-" + c.dataset.tool))
  );
  $("backBtn").addEventListener("click", () => show("home"));
  $("brand").addEventListener("click", () => show("home"));
  if (tg) tg.BackButton.onClick(() => show("home"));

  /* ---------- Tartiblanadigan ro'yxat (rasm va merge uchun) ---------- */
  function createSortable({ listEl, runBtn, minItems, isImage, onEdit }) {
    let items = []; // {file, url?}

    function render() {
      listEl.innerHTML = "";
      items.forEach((it, i) => {
        const li = document.createElement("li");
        li.className = "item";

        const num = document.createElement("span");
        num.className = "num";
        num.textContent = i + 1;
        li.appendChild(num);

        if (isImage) {
          const img = document.createElement("img");
          img.src = it.url;
          img.alt = "";
          li.appendChild(img);
        } else {
          const ico = document.createElement("span");
          ico.className = "pdf-ico";
          ico.textContent = "PDF";
          li.appendChild(ico);
        }

        const name = document.createElement("div");
        name.className = "name";
        name.textContent = it.file.name;
        const size = document.createElement("span");
        size.className = "size";
        size.textContent = fmtSize(it.file.size);
        name.appendChild(size);
        li.appendChild(name);

        const ctrl = document.createElement("div");
        ctrl.className = "ctrl";
        const mk = (label, title, disabled, fn) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = label;
          b.title = title;
          b.disabled = disabled;
          b.addEventListener("click", fn);
          ctrl.appendChild(b);
        };
        mk("↑", "Yuqoriga", i === 0, () => move(i, -1));
        mk("↓", "Pastga", i === items.length - 1, () => move(i, 1));
        if (onEdit) mk("✂️", "Kesish / Skaner", false, () => onEdit(i));
        mk("✕", "Olib tashlash", false, () => remove(i));
        li.appendChild(ctrl);
        listEl.appendChild(li);
      });
      runBtn.disabled = items.length < minItems;
    }

    function move(i, d) {
      const j = i + d;
      if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]];
      render();
    }
    function remove(i) {
      const [it] = items.splice(i, 1);
      if (it.url) URL.revokeObjectURL(it.url);
      render();
    }
    function add(files) {
      for (const f of files) {
        items.push({ file: f, url: isImage ? URL.createObjectURL(f) : null });
      }
      render();
    }
    function clear() {
      items.forEach((it) => it.url && URL.revokeObjectURL(it.url));
      items = [];
      render();
    }
    // Rasmni qayta ishlangan fayl bilan almashtirish (skaner natijasi)
    function update(i, file) {
      const old = items[i];
      if (old && old.url) URL.revokeObjectURL(old.url);
      items[i] = { file, url: isImage ? URL.createObjectURL(file) : null };
      render();
    }
    return {
      add, clear, update,
      get(i) { return items[i] && items[i].file; },
      get files() { return items.map((i) => i.file); },
    };
  }

  function wireDrop(labelEl, inputEl, onFiles, accept) {
    inputEl.addEventListener("change", () => {
      onFiles([...inputEl.files]);
      inputEl.value = "";
    });
    ["dragenter", "dragover"].forEach((ev) =>
      labelEl.addEventListener(ev, (e) => { e.preventDefault(); labelEl.classList.add("over"); })
    );
    ["dragleave", "drop"].forEach((ev) =>
      labelEl.addEventListener(ev, (e) => { e.preventDefault(); labelEl.classList.remove("over"); })
    );
    labelEl.addEventListener("drop", (e) => {
      const files = [...e.dataTransfer.files].filter(accept);
      if (files.length) onFiles(files);
    });
  }

  const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const isImg = (f) => f.type.startsWith("image/");

  /* ================= 1) RASM -> PDF ================= */
  const imgList = createSortable({
    listEl: $("imgList"), runBtn: $("imgRun"), minItems: 1, isImage: true,
    onEdit: (i) => openScanner(i),
  });
  wireDrop(document.querySelector('label[for="imgInput"]'), $("imgInput"),
    (files) => imgList.add(files.filter(isImg)), isImg);
  $("imgClear").addEventListener("click", () => { imgList.clear(); setStatus("imgStatus", ""); });

  // JPG/PNG to'g'ridan-to'g'ri, qolganlari (WEBP va h.k.) canvas orqali PNG ga
  async function embedImage(pdf, file) {
    const buf = await readBuf(file);
    if (file.type === "image/jpeg") return pdf.embedJpg(buf);
    if (file.type === "image/png") return pdf.embedPng(buf);
    const bmp = await createImageBitmap(file);
    const c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    return pdf.embedPng(await blob.arrayBuffer());
  }

  $("imgRun").addEventListener("click", async () => {
    const btn = $("imgRun");
    btn.disabled = true;
    try {
      const pdf = await PDFDocument.create();
      const files = imgList.files;
      for (let i = 0; i < files.length; i++) {
        setStatus("imgStatus", `Qayta ishlanmoqda: ${i + 1}/${files.length}…`);
        const img = await embedImage(pdf, files[i]);
        const page = pdf.addPage([img.width, img.height]);
        page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
      }
      const bytes = await pdf.save();
      download(bytes, "rasmlar.pdf");
      setStatus("imgStatus", `Tayyor! ${files.length} ta rasm PDF qilindi (${fmtSize(bytes.length)}).`, "ok");
    } catch (e) {
      console.error(e);
      setStatus("imgStatus", "Xatolik: rasmlarni o'qib bo'lmadi.", "error");
    } finally {
      btn.disabled = imgList.files.length < 1;
    }
  });

  /* ============ HUJJAT SKANERI (Cropper.js + filtrlar) ============ */
  let scanner = null;      // Cropper instansiyasi
  let scanIndex = -1;      // tahrirlanayotgan rasm indeksi
  let scanFilter = "orig";
  let scanPreviewTimer = null;
  let scanUrl = null;

  // Piksel qayta ishlash: yorqin hujjat (fon oqarishi) yoki B&W (Otsu chegarasi)
  function applyScanFilter(canvas, mode) {
    if (mode === "orig") return canvas;
    const ctx = canvas.getContext("2d");
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

    if (mode === "bright") {
      // kontrast 1.4x, yorqinlik +20, yorqin fon (lum > 185) to'liq oq
      for (let i = 0; i < d.length; i += 4) {
        let r = clamp((d[i] - 128) * 1.4 + 148);
        let g = clamp((d[i + 1] - 128) * 1.4 + 148);
        let b = clamp((d[i + 2] - 128) * 1.4 + 148);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 185) { r = g = b = 255; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
    } else if (mode === "bw") {
      // Otsu usuli bilan global chegara topib, qog'oz oppoq, matn qop-qora
      const n = canvas.width * canvas.height;
      const gray = new Uint8Array(n);
      const hist = new Array(256).fill(0);
      for (let p = 0, i = 0; p < n; p++, i += 4) {
        const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        gray[p] = l;
        hist[l]++;
      }
      let sumAll = 0;
      for (let t = 0; t < 256; t++) sumAll += t * hist[t];
      let wB = 0, sumB = 0, best = -1, thr = 128;
      for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (!wB) continue;
        const wF = n - wB;
        if (!wF) break;
        sumB += t * hist[t];
        const mB = sumB / wB, mF = (sumAll - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > best) { best = between; thr = t; }
      }
      for (let p = 0, i = 0; p < n; p++, i += 4) {
        const v = gray[p] > thr ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  function renderScanPreview() {
    if (!scanner) return;
    const src = scanner.getCroppedCanvas({ maxWidth: 900, maxHeight: 900, fillColor: "#fff" });
    const out = applyScanFilter(src, scanFilter);
    const box = $("scanPreview");
    box.innerHTML = "";
    box.appendChild(out);
  }
  function schedulePreview() {
    clearTimeout(scanPreviewTimer);
    scanPreviewTimer = setTimeout(renderScanPreview, 200);
  }

  function setScanFilter(mode) {
    scanFilter = mode;
    document.querySelectorAll(".fbtn").forEach((b) =>
      b.classList.toggle("active", b.dataset.filter === mode));
    renderScanPreview();
  }

  function closeScanner() {
    clearTimeout(scanPreviewTimer);
    if (scanner) { scanner.destroy(); scanner = null; }
    if (scanUrl) { URL.revokeObjectURL(scanUrl); scanUrl = null; }
    $("scanPreview").innerHTML = "";
    $("scanModal").classList.add("hidden");
    scanIndex = -1;
  }

  function openScanner(i) {
    const file = imgList.get(i);
    if (!file) return;
    if (typeof Cropper === "undefined") {
      toast("Kesish kutubxonasi yuklanmadi (internet aloqasini tekshiring).");
      return;
    }
    closeScanner();
    scanIndex = i;
    scanFilter = "orig";
    setScanFilter("orig");
    $("scanModal").classList.remove("hidden");

    scanUrl = URL.createObjectURL(file);
    const img = $("scanImg");
    img.onload = () => {
      scanner = new Cropper(img, {
        viewMode: 1,
        dragMode: "move",
        autoCropArea: 0.92,
        background: false,
        responsive: true,
        checkOrientation: true,
        ready: () => renderScanPreview(),
        crop: () => schedulePreview(),
      });
    };
    img.onerror = () => {
      closeScanner();
      toast("Rasmni ochib bo'lmadi.");
    };
    img.src = scanUrl;
  }

  $("scanClose").addEventListener("click", closeScanner);
  $("scanCancel").addEventListener("click", closeScanner);
  $("scanModal").addEventListener("click", (e) => { if (e.target.id === "scanModal") closeScanner(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("scanModal").classList.contains("hidden")) closeScanner();
  });
  $("scanRotate").addEventListener("click", () => {
    if (!scanner) return;
    scanner.rotate(90);
    renderScanPreview();
  });
  $("scanReset").addEventListener("click", () => {
    if (!scanner) return;
    scanner.reset();
    renderScanPreview();
  });
  document.querySelectorAll(".fbtn").forEach((b) =>
    b.addEventListener("click", () => setScanFilter(b.dataset.filter)));

  $("scanSave").addEventListener("click", () => {
    if (!scanner || scanIndex < 0) return;
    const btn = $("scanSave");
    btn.disabled = true;
    try {
      // Asl o'lchamdagi kesilgan va burilgan tasvir + tanlangan filtr
      const canvas = applyScanFilter(scanner.getCroppedCanvas({ fillColor: "#fff" }), scanFilter);
      canvas.toBlob((blob) => {
        btn.disabled = false;
        if (!blob) { toast("Saqlab bo'lmadi, qayta urinib ko'ring."); return; }
        const orig = imgList.get(scanIndex);
        const base = (orig && orig.name.replace(/\.[^.]+$/, "")) || "rasm";
        const file = new File([blob], `${base}_skan.jpg`, { type: "image/jpeg" });
        imgList.update(scanIndex, file);
        closeScanner();
        toast("Saqlandi ✅");
      }, "image/jpeg", 0.92);
    } catch (e) {
      console.error(e);
      btn.disabled = false;
      toast("Xatolik: rasmni qayta ishlab bo'lmadi.");
    }
  });

  /* ================= 2) MERGE ================= */
  const mergeList = createSortable({
    listEl: $("mergeList"), runBtn: $("mergeRun"), minItems: 2, isImage: false,
  });
  wireDrop(document.querySelector('label[for="mergeInput"]'), $("mergeInput"),
    (files) => mergeList.add(files.filter(isPdf)), isPdf);
  $("mergeClear").addEventListener("click", () => { mergeList.clear(); setStatus("mergeStatus", ""); });

  $("mergeRun").addEventListener("click", async () => {
    const btn = $("mergeRun");
    btn.disabled = true;
    try {
      const out = await PDFDocument.create();
      const files = mergeList.files;
      for (let i = 0; i < files.length; i++) {
        setStatus("mergeStatus", `Birlashtirilmoqda: ${i + 1}/${files.length}…`);
        const src = await PDFDocument.load(await readBuf(files[i]), { ignoreEncryption: false });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      }
      const bytes = await out.save();
      download(bytes, "birlashtirilgan.pdf");
      setStatus("mergeStatus", `Tayyor! Jami ${out.getPageCount()} sahifa (${fmtSize(bytes.length)}).`, "ok");
    } catch (e) {
      console.error(e);
      setStatus("mergeStatus", "Xatolik: fayl buzilgan yoki parol bilan himoyalangan bo'lishi mumkin.", "error");
    } finally {
      btn.disabled = mergeList.files.length < 2;
    }
  });

  /* ================= 3) SPLIT ================= */
  let splitFile = null;
  let splitPages = 0;

  async function loadSplit(file) {
    if (!file || !isPdf(file)) return setStatus("splitStatus", "Iltimos, PDF fayl tanlang.", "error");
    try {
      const doc = await PDFDocument.load(await readBuf(file));
      splitFile = file;
      splitPages = doc.getPageCount();
      $("splitInfo").textContent = `📎 ${file.name} — ${splitPages} sahifa (${fmtSize(file.size)})`;
      $("splitRange").placeholder = `Masalan: 1-${Math.min(3, splitPages)}${splitPages > 4 ? ", 5" : ""}`;
      $("splitRun").disabled = false;
      setStatus("splitStatus", "");
    } catch (e) {
      splitFile = null;
      $("splitRun").disabled = true;
      $("splitInfo").textContent = "";
      setStatus("splitStatus", "Xatolik: PDF ni o'qib bo'lmadi.", "error");
    }
  }
  wireDrop(document.querySelector('label[for="splitInput"]'), $("splitInput"),
    (f) => loadSplit(f[0]), isPdf);

  // "1-3, 5" -> [0,1,2,4]  (0-asosli indekslar), tartib va takrorlar saqlanadi
  function parseRanges(str, max) {
    const out = [];
    const parts = str.split(/[,;\s]+/).filter(Boolean);
    if (!parts.length) throw new Error("Sahifa raqamlarini kiriting.");
    for (const p of parts) {
      const m = p.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
      if (!m) throw new Error(`Noto'g'ri format: "${p}"`);
      const a = +m[1], b = m[2] ? +m[2] : a;
      if (a < 1 || b < 1 || a > max || b > max)
        throw new Error(`Sahifa 1 dan ${max} gacha bo'lishi kerak ("${p}").`);
      if (a <= b) for (let i = a; i <= b; i++) out.push(i - 1);
      else for (let i = a; i >= b; i--) out.push(i - 1);
    }
    return out;
  }

  $("splitRun").addEventListener("click", async () => {
    const btn = $("splitRun");
    btn.disabled = true;
    try {
      const idx = parseRanges($("splitRange").value, splitPages);
      setStatus("splitStatus", "Ajratilmoqda…");
      const src = await PDFDocument.load(await readBuf(splitFile));
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, idx);
      pages.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      download(bytes, "ajratilgan.pdf");
      setStatus("splitStatus", `Tayyor! ${idx.length} ta sahifa ajratildi.`, "ok");
    } catch (e) {
      setStatus("splitStatus", e.message || "Xatolik yuz berdi.", "error");
    } finally {
      btn.disabled = !splitFile;
    }
  });

  /* ================= 4) PDF -> TEXT ================= */
  let extractedText = "";
  let txtName = "matn";

  // OCR tillari: rus + ingliz + o'zbek (lotin). Til ma'lumotlari birinchi marta yuklanadi va keshlanadi.
  const OCR_LANGS = "rus+eng+uzb";
  const OCR_LANG_PATH = "https://tessdata.projectnaptha.com/4.0.0_fast";
  let ocrWorker = null;
  let ocrListener = null; // joriy OCR progress tinglovchisi

  // Tesseract fayllari aniq versiyaga bog'langan (tesseract.js@5 va tesseract.js-core@5)
  const OCR_WORKER_PATH = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js";
  const OCR_CORE_PATH = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1";

  async function getOcrWorker() {
    if (ocrWorker) return ocrWorker;
    if (typeof Tesseract === "undefined")
      throw new Error("OCR kutubxonasi (Tesseract.js) yuklanmadi. Internet aloqasini yoki brauzer blokerini tekshiring.");
    try {
      ocrWorker = await Tesseract.createWorker(OCR_LANGS, 1, {
        workerPath: OCR_WORKER_PATH,
        corePath: OCR_CORE_PATH,
        langPath: OCR_LANG_PATH,
        logger: (m) => ocrListener && ocrListener(m),
      });
    } catch (e) {
      console.error("OCR init xatosi:", e);
      throw new Error(`OCR tillari (${OCR_LANGS}) yuklanmadi. Tarmoqni tekshirib, qayta urinib ko'ring.`);
    }
    return ocrWorker;
  }

  // pdf.js dagi matn elementlaridan satrlarni yig'ish
  function textFromContent(content) {
    let line = "", text = "";
    for (const it of content.items) {
      line += it.str;
      if (it.hasEOL) { text += line + "\n"; line = ""; }
      else if (it.str && !it.str.endsWith(" ")) line += " ";
    }
    return (text + line).trim();
  }

  // Skaner sahifani canvasga chizib, Tesseract orqali matnini o'qish
  async function ocrPage(page) {
    const vp = page.getViewport({ scale: 2 }); // ~144 dpi — OCR uchun yetarli aniqlik
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(canvas);
    canvas.width = canvas.height = 0; // xotirani bo'shatish
    return data.text.trim();
  }

  function setTxtProgress(frac) {
    const pct = Math.min(100, Math.round(frac * 100));
    $("txtBar").style.width = pct + "%";
    $("txtProgress").classList.remove("hidden");
    return pct;
  }

  async function extractText(file) {
    if (!file || !isPdf(file)) return setStatus("txtStatus", "Iltimos, PDF fayl tanlang.", "error");
    $("txtOut").classList.add("hidden");
    $("txtActions").classList.add("hidden");
    $("txtProgress").classList.add("hidden");
    setStatus("txtStatus", "Matn o'qilmoqda: 0%…");
    try {
      const pdf = await pdfjsLib.getDocument({ data: (await readBuf(file)).slice(0) }).promise;
      const n = pdf.numPages;
      const chunks = [];
      let ocrCount = 0, foundCount = 0;

      for (let i = 1; i <= n; i++) {
        const page = await pdf.getPage(i);
        let text = textFromContent(await page.getTextContent());

        if (text) {
          foundCount++;
        } else {
          // Matn qatlami yo'q — skaner qilingan sahifa: OCR
          ocrCount++;
          ocrListener = (m) => {
            if (m.status === "recognizing text") {
              const pct = setTxtProgress((i - 1 + m.progress) / n);
              setStatus("txtStatus", `Matn o'qilmoqda: ${pct}%… (${i}/${n} sahifa, OCR)`);
            } else if (m.status && m.status.includes("loading")) {
              setStatus("txtStatus", `OCR tillari yuklanmoqda… (bir martalik)`);
            }
          };
          try {
            text = await ocrPage(page);
          } finally {
            ocrListener = null;
          }
          foundCount += text ? 1 : 0;
        }

        chunks.push(`--- ${i}-sahifa ---\n${text || "(matn topilmadi)"}`);
        const pct = setTxtProgress(i / n);
        setStatus("txtStatus", `Matn o'qilmoqda: ${pct}%… (${i}/${n} sahifa)`);
      }

      if (foundCount === 0) {
        setStatus("txtStatus", "Bu PDF da matn topilmadi.", "error");
        return;
      }

      extractedText = chunks.join("\n\n");
      txtName = file.name.replace(/\.pdf$/i, "") || "matn";
      $("txtOut").value = extractedText;
      $("txtOut").classList.remove("hidden");
      $("txtActions").classList.remove("hidden");
      const ocrNote = ocrCount ? ` (${ocrCount} sahifa OCR orqali o'qildi)` : "";
      setStatus("txtStatus", `Tayyor! ${n} sahifadan ${extractedText.length} belgi olindi${ocrNote}.`, "ok");
    } catch (e) {
      console.error(e);
      setStatus("txtStatus", e.message || "Xatolik: PDF ni o'qib bo'lmadi.", "error");
    }
  }
  wireDrop(document.querySelector('label[for="txtInput"]'), $("txtInput"),
    (f) => extractText(f[0]), isPdf);

  $("txtCopy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(extractedText);
    } catch (_) {
      $("txtOut").select();
      document.execCommand("copy");
    }
    toast("Nusxalandi ✅");
  });
  $("txtDownload").addEventListener("click", () =>
    download(new TextEncoder().encode(extractedText), txtName + ".txt", "text/plain;charset=utf-8")
  );

  /* ================= 5) COMPRESS ================= */
  // scale — render o'lchami (1 = 72 dpi), quality — JPEG sifati
  const LEVELS = {
    light:  { scale: 2.0, quality: 0.85 },
    medium: { scale: 1.5, quality: 0.65 },
    strong: { scale: 1.2, quality: 0.45 },
  };
  let compFile = null;

  async function loadCompress(file) {
    if (!file || !isPdf(file)) return setStatus("compStatus", "Iltimos, PDF fayl tanlang.", "error");
    try {
      const doc = await pdfjsLib.getDocument({ data: (await readBuf(file)).slice(0) }).promise;
      compFile = file;
      $("compInfo").textContent = `📎 ${file.name} — ${doc.numPages} sahifa (${fmtSize(file.size)})`;
      $("compRun").disabled = false;
      setStatus("compStatus", "");
    } catch (e) {
      compFile = null;
      $("compRun").disabled = true;
      $("compInfo").textContent = "";
      setStatus("compStatus", "Xatolik: PDF ni o'qib bo'lmadi (parol bo'lishi mumkin).", "error");
    }
  }
  wireDrop(document.querySelector('label[for="compInput"]'), $("compInput"),
    (f) => loadCompress(f[0]), isPdf);

  function canvasToJpeg(canvas, quality) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob xato"))), "image/jpeg", quality)
    );
  }

  // Har bir sahifani canvasga chizib, JPEG qilib, yangi PDF ga joylaydi
  async function compressPdf(buf, { scale, quality }, onProgress) {
    const src = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
    const out = await PDFDocument.create();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });

    for (let i = 1; i <= src.numPages; i++) {
      onProgress(i, src.numPages);
      const page = await src.getPage(i);
      const vp = page.getViewport({ scale });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      const jpg = await canvasToJpeg(canvas, quality);
      const img = await out.embedJpg(await jpg.arrayBuffer());
      const base = page.getViewport({ scale: 1 }); // sahifa o'lchami (pt)
      const p = out.addPage([base.width, base.height]);
      p.drawImage(img, { x: 0, y: 0, width: base.width, height: base.height });
      page.cleanup();
    }
    return out.save();
  }

  $("compRun").addEventListener("click", async () => {
    const btn = $("compRun");
    btn.disabled = true;
    try {
      const original = await readBuf(compFile);
      const level = LEVELS[$("compLevel").value];
      const bytes = await compressPdf(original, level, (i, n) =>
        setStatus("compStatus", `Siqilmoqda: ${i}/${n} sahifa…`)
      );
      const before = original.byteLength, after = bytes.length;
      const baseName = compFile.name.replace(/\.pdf$/i, "") || "fayl";

      if (after >= before) {
        // Siqish foyda bermadi (masalan, matnli vektor PDF) — asl faylni beramiz
        download(original, compFile.name);
        setStatus("compStatus",
          `Hajmi kamaymadi (${fmtSize(before)} → ${fmtSize(after)}), shuning uchun asl fayl yuklandi.`);
      } else {
        download(bytes, baseName + "_siqilgan.pdf");
        const pct = Math.round((1 - after / before) * 100);
        setStatus("compStatus",
          `Tayyor! ${fmtSize(before)} → ${fmtSize(after)} (−${pct}%).`, "ok");
      }
    } catch (e) {
      console.error(e);
      setStatus("compStatus", "Xatolik: PDF ni siqib bo'lmadi.", "error");
    } finally {
      btn.disabled = !compFile;
    }
  });
})();
