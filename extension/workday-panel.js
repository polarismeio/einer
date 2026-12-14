// Chrome can report windowId -1 for a side panel. Ask the visible panel
// which job tab it belongs to before opening another copy of the UI.
export function panelOpen(tabId){
 return chrome.runtime.sendMessage({type:'einer-panel-visible',tabId}).catch(()=>false);
}
