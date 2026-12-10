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
  button.textContent = "+";
  button.setAttribute("aria-label", "Open Einer");
  button.title = "Open Einer";
  button.style.cssText = "display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:50%;padding:0;background:#205443;color:white;font:28px/1 system-ui;cursor:pointer;box-shadow:0 2px 8px #0003;";
  button.onclick = event => {
    if (event.isTrusted) chrome.runtime.sendMessage({ type: "open-einer" }).catch(() => {});
  };
  root.append(button);
  document.documentElement.append(host);
})();
