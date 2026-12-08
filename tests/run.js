const fs = require('fs'); const path = require('path');
const dir = __dirname;
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort();

async function main(){
  let failed = 0, passed = 0;
  for (const f of files){
    const mod = require(path.join(dir, f));
    console.log('\n# ' + mod.name);
    for (const [title, fn] of mod.cases){
      try { await fn(); console.log('  PASS  ' + title); passed++; }
      catch(e){ console.log('  FAIL  ' + title + '\n        ' + e.message); failed++; }
    }
  }
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
main();
