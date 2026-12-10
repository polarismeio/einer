(() => {
  const id = "einer-page-launcher-" + chrome.runtime.id;
  // Replace any old launcher whose extension context was invalidated by an update.
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.id = id;
  host.style.cssText = "all:initial!important;position:fixed!important;top:16px!important;right:16px!important;z-index:2147483647!important;display:block!important;";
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
  button.setAttribute("aria-label", "Open Einer");
  button.title = "Open Einer";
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
  button.onclick = event => {
    if (!event.isTrusted || (dragged && event.detail !== 0)) return;
    chrome.runtime.sendMessage({ type: "open-einer" }).catch(() => {});
  };
  root.append(style, button);
  document.documentElement.append(host);
  chrome.storage.local.get("launcherPosition").then(({ launcherPosition: p }) => {
    if (!interacted && p && [p.x, p.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) {
      place(p.x, p.y);
    }
  }).catch(() => {});
})();
