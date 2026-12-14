// Workday keeps a separate account per employer. The generated password stays in
// this Chrome profile so Einer can sign in again and the applicant can copy it.
const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%'];
const index=n=>{
 const byte=new Uint8Array(1);
 do{crypto.getRandomValues(byte);}while(byte[0]>=256-256%n);
 return byte[0]%n;
};
export function newPassword(size=20){
 const alphabet=groups.join(''),chars=groups.map(group=>group[index(group.length)]);
 while(chars.length<size)chars.push(alphabet[index(alphabet.length)]);
 for(let i=chars.length-1;i>0;i--){const j=index(i+1);[chars[i],chars[j]]=[chars[j],chars[i]];}
 return chars.join('');
}
const key=(url,email)=>'workday-account:'+new URL(url).origin+':'+email.trim().toLowerCase();
export async function workdayAccount(url,email){
 if(!email)return null;
 const name=key(url,email);
 return (await chrome.storage.local.get(name))[name]||null;
}
export async function saveWorkdayAccount(url,email,account){
 await chrome.storage.local.set({[key(url,email)]:account});
}
