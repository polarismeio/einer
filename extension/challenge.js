// A site's own "verify you are human" screen belongs to the person using the
// browser. Einer only recognises it so that it can stop and wait: it never
// touches the check, and carries on once the page stops showing it.
//
// Injected into the top document, so it must not use anything outside itself.
// A document is passed in so tests can supply a stand-in.
export function humanCheck(doc=document){
 const text=(doc.body?.innerText||'').replace(/\s+/g,' ').trim().slice(0,4000);
 const title=(doc.title||'').trim();
 // The site refused the request outright; waiting cannot fix that.
 if(/^(attention required|access denied|error 10\d\d)\b/i.test(title)&&/cloudflare/i.test(title+' '+text)||
    /sorry, you have been blocked|you are unable to access|error code:? ?10\d\d/i.test(text)&&/cloudflare/i.test(text))return 'blocked';
 const widget=doc.querySelector('iframe[src*="challenges.cloudflare.com"],.cf-turnstile,#challenge-form,#cf-challenge-running,#challenge-running,[name="cf-turnstile-response"]');
 const words=/^(just a moment|one moment|checking your browser|security check|verifying you are human)/i.test(title)||
  /verify(ing)? (that )?you are (a )?human|checking (if|that) the site connection is secure|needs to review the security of your connection|performing security verification|enable javascript and cookies to continue/i.test(text);
 // A real application page may carry a small embedded widget; only a page with
 // little else on it is the check itself.
 const alone=text.length<600;
 return words&&(widget||alone)||widget&&alone?'check':'';
}
