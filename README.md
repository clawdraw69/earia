# Earia 0.7

Earia is an adult fantasy role-playing game for Windows. The narrator and the scene images both run through the OpenUncensored API with the player's own key; there is no local model, GPU, Python or multi-gigabyte download.

- English and Hungarian interface, switchable at first run and in the game header.
- Character creation with a fixed nude pose, species base appearance and a free-text description used by both the narrator and the image prompt.
- Scene images from the accepted character description; no reference pipeline yet.
- The API key is stored encrypted for the Windows user.

## Start

Extract the folder to a writable place and run `START.cmd` (English) or `INDITAS.cmd` (Hungarian). On first run choose a language, paste your own `ou-` API key and check it. The game opens at `http://127.0.0.1:43201`.

Requirements: Windows 10/11 x64, a browser, internet. Node is bundled. Images cost about $0.01–0.04 each from your own credit.

Details: [README.en.md](README.en.md) · tests: `runtime\node.exe --test tests/*.test.mjs`

---

# Earia 0.7 (magyar)

Az Earia felnőtt fantasy szerepjáték Windowshoz. A mesélő és a jelenetképek is az OpenUncensored API-n futnak, a játékos saját kulcsával; nincs helyi modell, GPU, Python vagy több gigabájtos letöltés.

- Magyar és angol felület, az első indításnál és a játék fejlécében váltható.
- Karakteralkotás fix, meztelen pózzal, faji alapkinézettel és szabadszöveges leírással, amit a mesélő és a képprompt is használ.
- Jelenetképek az elfogadott karakterleírásból; referencia-lánc egyelőre nincs.
- Az API-kulcs a Windows-felhasználóhoz kötve, titkosítva tárolódik.

## Indítás

Csomagold ki a mappát egy írható helyre, és indítsd az `INDITAS.cmd`-t (magyar) vagy a `START.cmd`-t (angol). Első indításkor válassz nyelvet, illeszd be a saját `ou-` kulcsodat, és ellenőrizd. A játék a `http://127.0.0.1:43201` címen nyílik.

Követelmény: Windows 10/11 x64, böngésző, internet. A Node a csomagban van. A képek a saját kreditedből kb. $0,01–0,04/db áron mennek.

Részletek: [README.hu.md](README.hu.md) · tesztek: `runtime\node.exe --test tests/*.test.mjs`
