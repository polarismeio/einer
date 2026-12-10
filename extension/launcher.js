(() => {
  globalThis.einerLauncherCleanup?.();
  const id = "einer-page-launcher-" + chrome.runtime.id;
  // Replace any old launcher whose extension context was invalidated by an update.
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.id = id;
  host.style.cssText = "all:initial!important;position:fixed!important;top:16px!important;right:16px!important;z-index:2147483647!important;display:none!important;";
  const root = host.attachShadow({ mode: "closed" });
  const button = document.createElement("button");
  button.type = "button";
  const style = document.createElement("style");
  style.textContent = `
    button::before, button::after {
      content: ""; grid-area: 1 / 1; width: 18px; height: 2px;
      border-radius: 1px; background: currentColor; pointer-events: none;
    }
    button::after { transform: rotate(90deg); }
  `;
  button.setAttribute("aria-label", "Save this link to Notion");
  button.title = "Save this link to Notion";
  button.style.cssText = "display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:50%;padding:0;background:#205443;color:white;touch-action:none;user-select:none;box-sizing:border-box;margin:0;cursor:pointer;box-shadow:0 2px 8px #0003;";
  let press;
  let dragged = false;
  let position;
  let interacted = false;
  function place(x, y) {
    position = { x, y };
    for (const [edge, fraction] of [["left", x], ["top", y]]) {
      host.style.setProperty(edge, `calc(${fraction * 100}% - ${fraction * 44}px)`, "important");
    }
    host.style.setProperty("right", "auto", "important");
  }
  button.onpointerdown = event => {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0) return;
    interacted = true;
    dragged = false;
    const rect = host.getBoundingClientRect();
    press = { id: event.pointerId, x: event.clientX, y: event.clientY,
      offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
    button.setPointerCapture(event.pointerId);
  };
  button.onpointermove = event => {
    if (press?.id !== event.pointerId) return;
    if (!dragged && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5) return;
    dragged = true;
    const viewport = document.documentElement;
    const fraction = (pixel, extent) => Math.max(0, Math.min(1, pixel / Math.max(1, extent - 44)));
    place(fraction(event.clientX - press.offsetX, viewport.clientWidth),
          fraction(event.clientY - press.offsetY, viewport.clientHeight));
  };
  button.onpointerup = event => {
    if (press?.id !== event.pointerId) return;
    press = null;
    if (dragged) chrome.storage.local.set({ launcherPosition: position }).catch(() => {});
  };
  button.onlostpointercapture = button.onpointercancel = () => { press = null; };
  const feedback = document.createElement("span");
  feedback.setAttribute("role", "status");
  feedback.style.cssText = "position:absolute;inset-inline-end:0;top:48px;width:max-content;max-width:200px;background:#172922;color:white;border-radius:6px;padding:6px 9px;font:13px/1.4 system-ui;";
  feedback.hidden = true;
  let timer;
  button.onclick = async event => {
    if (!event.isTrusted || (dragged && event.detail !== 0)) return;
    if (button.disabled) return;
    button.disabled = true;
    clearTimeout(timer);
    feedback.style.insetInlineEnd = host.getBoundingClientRect().left < 200 ? "auto" : "0";
    feedback.style.top = host.getBoundingClientRect().bottom + 90 > window.innerHeight ? "auto" : "48px";
    feedback.style.bottom = feedback.style.top === "auto" ? "48px" : "auto";
    feedback.hidden = false;
    feedback.textContent = "Saving…";
    try {
      const result = await chrome.runtime.sendMessage({ type: "save-notion-job" });
      feedback.textContent = result?.text || "Could not confirm the save.";
    } catch { feedback.textContent = "Could not reach Einer. Reload the page and retry."; }
    finally { button.disabled = false; timer = setTimeout(() => { feedback.hidden = true; }, 5000); }
  };
  let visibilityUpdated = false;
  function setPopupVisibility(open) {
    host.style.setProperty("display", open ? "none" : "block", "important");
  }
  function onPopupMessage(message) {
    if (message?.type !== "einer-popup-visibility") return;
    visibilityUpdated = true;
    setPopupVisibility(message.open);
  }
  chrome.runtime.onMessage.addListener(onPopupMessage);
  globalThis.einerLauncherCleanup = () => {
    chrome.runtime.onMessage.removeListener(onPopupMessage);
    clearTimeout(timer);
    host.remove();
  };
  chrome.runtime.sendMessage({ type: "einer-popup-state" }).then(state => {
    if (!visibilityUpdated) setPopupVisibility(state?.open === true);
  }).catch(() => {});
  root.append(style, button, feedback);
  document.documentElement.append(host);
  chrome.storage.local.get("launcherPosition").then(({ launcherPosition: p }) => {
    if (!interacted && p && [p.x, p.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) {
      place(p.x, p.y);
    }
  }).catch(() => {});
})();
