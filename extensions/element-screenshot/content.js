(() => {
  if (window.__elementScreenshotPickerInstalled) return;
  window.__elementScreenshotPickerInstalled = true;
  let overlayHost;
  let overlayRoot;
  let highlighted;
  let pointerPosition;
  let refreshFrame = 0;

  function stopPicker() {
    overlayHost?.remove();
    overlayHost = undefined;
    overlayRoot = undefined;
    highlighted = undefined;
    pointerPosition = undefined;
    if (refreshFrame) cancelAnimationFrame(refreshFrame);
    refreshFrame = 0;
    document.removeEventListener("mousemove", onMouseMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("scroll", onViewportChange, true);
    window.removeEventListener("resize", onViewportChange);
  }

  function getTargetAt(x, y) {
    if (!overlayHost) return null;
    const previousVisibility = overlayHost.style.visibility;
    overlayHost.style.visibility = "hidden";
    let target;
    try {
      target = document.elementFromPoint(x, y);
    } finally {
      overlayHost.style.visibility = previousVisibility;
    }
    return !target || target === document.documentElement || target === document.body ? null : target;
  }

  function updateHighlight(target) {
    if (!overlayRoot) return;
    const box = overlayRoot.querySelector(".highlight");
    if (!target) {
      highlighted = undefined;
      box.style.display = "none";
      return;
    }
    highlighted = target;
    const rect = target.getBoundingClientRect();
    box.style.display = "block";
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    overlayRoot.querySelector(".tag").textContent = target.tagName.toLowerCase();
  }

  function refreshHighlight() {
    if (!pointerPosition || !overlayRoot) return;
    updateHighlight(getTargetAt(pointerPosition.x, pointerPosition.y));
  }

  function onMouseMove(event) {
    pointerPosition = { x: event.clientX, y: event.clientY };
    refreshHighlight();
  }

  function onViewportChange() {
    if (!pointerPosition || !overlayRoot || refreshFrame) return;
    refreshFrame = requestAnimationFrame(() => {
      refreshFrame = 0;
      refreshHighlight();
    });
  }

  function onClick(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const target = getTargetAt(event.clientX, event.clientY);
    if (!target) return;
    pointerPosition = { x: event.clientX, y: event.clientY };
    updateHighlight(target);
    const rect = target.getBoundingClientRect();
    const payload = {
      type: "CAPTURE_ELEMENT",
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      viewport: { width: window.innerWidth, height: window.innerHeight }
    };
    stopPicker();
    chrome.runtime.sendMessage(payload, async (response) => {
      if (chrome.runtime.lastError || !response?.ok) {
        console.error("画像の取得に失敗しました:", response?.error || chrome.runtime.lastError?.message);
        return;
      }
      try {
        const blob = await (await fetch(response.dataUrl)).blob();
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob })
        ]);
      } catch (error) {
        console.error("クリップボードへのコピーに失敗しました:", error);
      }
    });
  }

  function onKeyDown(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stopPicker();
  }

  function startPicker() {
    stopPicker();
    overlayHost = document.createElement("div");
    overlayHost.tabIndex = -1;
    overlayHost.setAttribute("aria-label", "撮影する要素を選択。Escapeでキャンセル");
    overlayHost.style.cssText = "all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: auto; background: transparent; outline: none;";
    overlayRoot = overlayHost.attachShadow({ mode: "closed" });
    overlayRoot.innerHTML = `
      <style>
        .highlight, .hint { pointer-events: none; }
        .highlight { position: fixed; box-sizing: border-box; border: 2px solid #7c5cff; background: rgba(124,92,255,.12); border-radius: 3px; }
        .tag { position: absolute; top: -23px; left: -2px; padding: 3px 7px; border-radius: 4px 4px 0 0; background: #7c5cff; color: white; font: 12px/17px -apple-system,BlinkMacSystemFont,sans-serif; }
        .hint { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); padding: 9px 14px; border-radius: 8px; background: #222; color: white; box-shadow: 0 3px 16px #0004; font: 13px/18px -apple-system,BlinkMacSystemFont,sans-serif; }
      </style>
      <div class="hint">コピーする要素をクリック · Escでキャンセル</div>
      <div class="highlight"><span class="tag"></span></div>`;
    document.documentElement.append(overlayHost);
    overlayHost.focus({ preventScroll: true });
    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "START_ELEMENT_PICKER") startPicker();
  });
})();