chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await chrome.tabs.sendMessage(tab.id, { type: "START_ELEMENT_PICKER" });
  } catch (error) {
    console.error("要素選択を開始できませんでした:", error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== "CAPTURE_ELEMENT" || !sender.tab?.windowId) return;
  (async () => {
    try {
      const screenshotUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" });
      const image = await createImageBitmap(await (await fetch(screenshotUrl)).blob());
      const { rect, viewport } = message;
      const scaleX = image.width / viewport.width;
      const scaleY = image.height / viewport.height;
      const left = Math.max(0, Math.floor(rect.left * scaleX));
      const top = Math.max(0, Math.floor(rect.top * scaleY));
      const right = Math.min(image.width, Math.ceil((rect.left + rect.width) * scaleX));
      const bottom = Math.min(image.height, Math.ceil((rect.top + rect.height) * scaleY));
      if (right <= left || bottom <= top) throw new Error("選択範囲が画面内にありません。");
      const canvas = new OffscreenCanvas(right - left, bottom - top);
      canvas.getContext("2d").drawImage(image, left, top, right - left, bottom - top, 0, 0, right - left, bottom - top);
      const png = await canvas.convertToBlob({ type: "image/png" });
      const bytes = new Uint8Array(await png.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      const dataUrl = `data:image/png;base64,${btoa(binary)}`;
      const filename = `element-screenshot-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      await chrome.downloads.download({ url: dataUrl, filename, saveAs: true });
      sendResponse({ ok: true });
    } catch (error) {
      console.error("スクリーンショットを保存できませんでした:", error);
      sendResponse({ ok: false, error: error.message });
    }
  })();
  return true;
});
