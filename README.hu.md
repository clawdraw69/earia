# Earia 0.7

API-alapú magyar/angol szerepjáték. Szöveg és kép is az OpenUncensored API-n fut, helyi GPU, Python vagy modell nélkül.

## Indítás

1. Csomagold ki a mappát egy írható helyre (pl. `C:\Games\earia`).
2. Indítsd az `INDITAS.cmd`-t (magyar) vagy a `START.cmd`-t (angol).
3. Első indításkor válassz nyelvet, illeszd be a saját `ou-` API-kulcsodat, és ellenőrizd.
4. A kulcsot a Windows-felhasználódhoz kötve, titkosítva tároljuk; a Beállításokban később is módosítható.

A játék a `http://127.0.0.1:43201` címen fut, a böngésző magától megnyílik. Kilépés a játék Kilépés gombjával.

## Követelmény

Windows 10/11 x64, böngésző, internet. A Node a csomagban van. A képek a te kreditedből fogynak (kb. $0,01–0,04/kép), a szöveg tokenenként; az egyenleg a Beállításokban látszik.

## Felépítés

- `packs/style` – stílus (prompt-előtagok, negatívok, méretek, modellek)
- `packs/species` – faji kánon és alap-lapok
- `prompts` – narrátorszabályok (magyar/angol)
- `saves` – saját játékok, karakterek, avatárok, referenciák, képek
- `config.json` – beállítások és titkosított kulcs

A mentés `game.json`, a karakterek saját mappában; az elfogadott karakterkép referencia, a fejportré avatar.

## Fejlesztés

```bat
runtime\node.exe --test tests/*.test.mjs
```

A tesztek API-mockkal futnak, fizetős hívást nem indítanak.
