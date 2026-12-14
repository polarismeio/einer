// Wait for the site to restore its draft before deciding what still needs work.
// Compare live snapshots in memory only. Never replay a stored set of answers.
export async function settledForm(read,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 let previous;
 for(let attempt=0;attempt<12;attempt++){
  const current=await read();
  const signature=JSON.stringify(current);
  if(!current.loading&&signature===previous)return current;
  previous=signature;
  await pause(450);
 }
 throw Error('The application is still changing. Wait for it to load, then press Apply again.');
}
