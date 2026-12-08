import {promises as fs} from 'node:fs';
const map = {
 'Nyelv': 'Language', 'Folytatás': 'Continue', 'Összeállítás': 'Setup', 'Törlés': 'Delete',
 'Fő NPC létrehozása': 'Create main NPC', 'Karakteralkotás': 'Character creation',
 'A történet készül…': 'Preparing the story…', 'Mesélő': 'Narrator', 'Emlékek': 'Memories',
 'A mesélő válaszol…': 'The narrator is answering…', 'Túl nagy kérés.': 'Request too large.',
 'Érvénytelen mentésazonosító.': 'Invalid save ID.', 'A mesélő még dolgozik.': 'The narrator is still working.',
 ' története': ' story', 'Nem található.': 'Not found.',
 'Új játék indul. Karakterek: ': 'A new game starts. Characters: ',
 '. A játékos elképzelése: ': ". The player's idea: ",
 'Érvénytelen API-kulcs.': 'Invalid API key.',
 'Előbb fejezd be a képgenerálást.': 'Finish the current image first.',
 'Hibás vagy lejárt API-kulcs.': 'Invalid or expired API key.',
 'Az API-hozzáférés tiltott.': 'API access forbidden.'
};
for (const file of ['c:/games/e/07/earia/public/i18n.js', 'c:/games/e/07/earia/locales/en.mjs']) {
  let t = await fs.readFile(file, 'utf8');
  const lines = [];
  for (const [k, v] of Object.entries(map)) {
    if (t.includes('  ' + JSON.stringify(k) + ':')) continue;
    lines.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(v) + ',');
  }
  if (!lines.length) continue;
  t = t.replace(/\n};/, '\n' + lines.join('\n') + '\n};');
  await fs.writeFile(file, t, 'utf8');
  console.log(file, '+', lines.length);
}
