# Earia 07 – állapot, 2026-12-08

## Mi ez

Új, tiszta API-alapú változat. Nincs helyi GPU, Python, modell; szöveg és kép is az OpenUncensored API-n megy, a felhasználó saját kulcsával. Célja a terjeszthető, karcsú program.

## Felépítés

- `server.mjs` – HTTP, munkamenet, validálás; `provider.mjs` – API-kliens (chat JSON-szerződéssel, generálás, edit, egyenleg, katalógus).
- `packs/style/default.json` – stílus, negatívok, méretek, modellek; `packs/species` – faji kánon + hat alap-lap.
- `images.mjs` – karakter- és jelenetprompt (faji alap, meztelenség, anatómia, fix póz), edit-hívás a faji, illetve karakterreferenciákkal.
- `config.mjs` + `key.mjs` – beállítások, DPAPI-kulcs; `prompts` – narrátor (hu/en); `rules`, `narrator`, `ooc`, `schema` – a 06-ból átvett, bevált mechanika.
- `public` – kompakt UI; első indítási varázsló nyelvvel, kulccsal, ingyenes ellenőrzéssel (`/models`, `/credits`), modellválasztással.

## Ellenőrzés

- Node tesztek: **7/7 zöld** (csomagvalidálás, prompt, beállítás, provider JSON-visszaesés, fordításlefedettség, szerver smoke, két referenciás jelenet-edit stubbal).
- Élő, fizetős próbák a kulccsal: karakterkép-edit a faji alap-lappal (832×1248), elfogadás (referencia + avatar), kezdő setup, egy narrátorkör. Költség ~$0,05.
- A szerver a 43201-en fut, a főoldal 200-at ad.

## Ismert korlátok

- A generálás szinkron kérés, 1–4 perc lehet; a felület közben státuszt mutat.
- A jelenet-editnél a két szereplő hasonlósága nem garantált; újragenerálás várható.
- A karakterképet a faji alap-lapból editálja a program; a hasonlóság a hangoló körben mérendő.
- Régi (06/04) mentésimport még nincs.
- A kép- és szövegköltség a felhasználó kreditéből megy; nincs költségplafon.

## Külső kódellenőrzés javításai (2026-12-08)

Megerősített és javított hibák:
- vonzalom iránya megfordítva (rules.orientationWeights, advanceTime, applyDesireEvents): 1=Homo, 7=Hetero most helyes nem szerint;
- kezdő vágy: seedDesire a validált karaktert kapja (nem üres objektumot);
- a játékos üzenete speaker=playerId (nem ooc), az OOC megmarad ooc-nak;
- `/api/quit` végpont: leállítja a szervert és kilép;
- mentett kép URL-je `/api/images/<id>/file` (a 404 javítva);
- a karakterleírás és a Finomítás a promptba kerül a póz előtt (levágás előtt); limit 95;
- köridő: az automatikus esemény csak elindítja a követést, a kézi körzárás von le egyszer;
- visszavonás: hiányzó előzményre érthető hiba, a beírt szöveg hiba után megmarad;
- a Beállítások képmodellje alapérték, a kézi képleírás bekerül a jelenetpromptba;
- a képmodell edit-képességét ellenőrzi a program; ha nincs, szöveges generálásra vált;
- `useReferences: false` mellett is kiválaszthatók a szereplők, a panel szövege ezt tükrözi;
- manifest „Boszorkány” kódolás javítva;
- az angol szótár kiegészítve (95+21 kulcs), a lefedettségteszt regexe javítva;
- explicit-felismerés szóhatárral; Origin-ellenőrzés a POST-okon.

Ellenőrzés: 13/13 teszt; élő smoke: Ursa férfi alap vonzalma 1, játékos üzenet helyes beszélővel mentődik, undo működik, `/api/quit` leállítja a szervert.

Nyitott: a `config.json` a titkosított kulcsot tartalmazza – továbbadás előtt törölni kell; valódi API-s körpróbát a jelenet-editre nem futtattunk.


## Kánon beépítése (2026-12-08)

A `data/world.json` és `world.en.json` a teljes DOCX alapján strukturált kánonra cserélve: világtörténet, földrajz, Kehely/Jégkarom külön, holdak és feral-napok, Nagy Ölelés és Út rítus, klánkultúrák és párkapcsolati modellek, megjelenés, biológia, ruha, papi mágia hat varázslata, wulf alkímia, boszorkány sperma-mágia, hét áldás és öröklés, vágy- és stamina-képletek, parancsok (CAPS, +CORE, MOON). A prompt a világot JSON-ként kapja (24 KB). Új `tests/lore.test.mjs`: Kehely/Jégkarom, feral-napok, varázslat- és áldásszám, vonzalmi alapok, HU/EN szerkezeti egyezés. Összesen 18/18 teszt.


## Kánoni mechanikák (2026-12-08)

Kódba emelve: Hold-éhség (telihold környékén vágy 10, stamina 7, három leadásig nincs vágycsökkenés), Dupla ejakuláció (első orgazmus után stamina 4, nem zár le), Mell-érzékenység (a mellbimbó elsődleges zóna, összeadódik a hüvellyel), orgazmus-áthúzás (a 2 staminás, érintett partner azonnal elélvez), valamint `spells` gyűjtés (tagító, mágvarázs, nedvvarázs, kötőnövelő, emlékvarázs, feral porok wulf férfin, érzékváltás). A mechanikát a program számolja, a modell csak a leadásokat és zónákat jelenti; a kör-panel mutatja a küszöb/kész/feral állapotot és a mechanikai naplót. Új `tests/mechanics.test.mjs` (5 eset), összesen 23/23 teszt.

## Képgenerálás minőség (2026-12-09)

Stílus a kért képi világra cserélve (színes furry fantasy illusztráció, tiszta kontúr, cel-shading), negatív szűkítve (fotó/3D/mosott színek/levágott végtag), `useReferences: true` + margózott faji lapok img2img módban (strength 0,62). A karakterprompt sorrendje: minőség, faj/azonosság, testalkat, arc/megjelenés, ruha, póz, stílus, finomítás; a keret 150 szó, a rövid leírás nem esik ki. Alapból ruha, explicit kapcsolóra meztelenség + anatómia. A jelenet kézi promptja bekerül és a helyszín/stílus elé kerül. A provider csak a dokumentált méreteket fogadja, negatív csak Civitai modellnél megy, `model_cannot_edit` esetén generálásra vált, Civitai kiesésnél `fallbackModel`. Napló: `logs/image.log` kulcs nélkül. Új `tests/image-quality.test.mjs` (11 eset), összesen 34/34 teszt. Élő próba: a Civitai kiesés miatt a tartalék modell készített 832×1248 képet.
