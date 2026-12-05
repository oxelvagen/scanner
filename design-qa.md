# CodeMemory – visuell och funktionell verifiering

Datum: 2026-12-05.

## Underlag

- Visuell målbild: `docs/design-reference.png`, det enda bildförslaget från föregående steg.
- Dator: `docs/desktop-scanner.jpg`, renderad i appens webbläsare med 1440 × 1024 CSS-pixlar, devicePixelRatio 1.
- Mobil: `docs/mobile-scanner.jpg`, viewport 390 × 844 CSS-pixlar, fullsidesskärmbild. `docs/mobile-record.jpg` visar en upplåst post med bild och eget fält.
- Mörkt tema: `docs/desktop-dark.jpg`.
- Offline: `docs/offline-record.jpg`, efter att previewservern stoppats och sidan laddats om.
- Helhetsjämförelse: `docs/design-comparison.png`, målbild till vänster och slutlig implementation till höger.
- Fokuserad jämförelse av bildlåset: `docs/vault-comparison.png`.

Målbilden är 1487 × 1058 bildpixlar och innehåller 58 pixlar browser chrome. Den översta browserdelen uteslöts före jämförelse. Appytan normaliserades till 720 × 512 i helhetsjämförelsen utan förvrängning; implementeringen normaliserades från 1440 × 1024 till samma storlek. Den fokuserade jämförelsen visar motsvarande bildlåsyta med normaliserad panelbredd.

## Tillstånd och avsiktliga skillnader

Målbilden visar en fungerande kamera med en fotad kod. Testdatorn har ingen tillgänglig kamera. Implementationens motsvarande yta visar därför det avsedda tillståndet utan kamera, med återförsök, bildinläsning och manuell inmatning. En dekorativ kodbild har inte ersatt den riktiga kameran. Ingen uppladdad bild visas i låst läge.

Mobilen använder en fast bottenmeny och en kolumn i stället för datorns sidomeny och två kolumner. Detta är den responsiva versionen av samma produktflöde, inte en avbildning av en telefonram.

## Granskning och iterationer

1. Första helhetsjämförelsen: huvudrubriken var mindre och kameraytan lägre än målbildens huvudsakliga proportioner. Detta klassades som P2 för hierarki och layouttäthet. Underlag: `docs/desktop-scanner-before.jpg`.
2. Korrigering: huvudrubriken ökades till 46 px på stora skärmar, en extra överrubrik på skanningssidan togs bort och kameraytan ökades från 400 till 450 px. Mobilens separata storlekar bevarades.
3. Nytt produktionsbygge installerades via den riktiga PWA-uppdateringsknappen. Nya skärmbilder togs vid samma desktopviewport, sedan skapades och granskades både helhetsjämförelsen och den fokuserade jämförelsen.

## De fem visuella kontrollområdena

- **Typografi:** lokalt paketerad Inter i 400/500/600/700, tydlig rubrikhierarki och vanliga produktstorlekar för etiketter och brödtext. Ingen klippt huvudrubrik eller överlappande text observerades. Små etiketter är mer återhållsamma än i den genererade målbilden; detta är en kvarvarande P3-smakskillnad.
- **Avstånd och layout:** sidomeny, toppfält, skanningsyta, bildlås och stegsekvens följer målbildens struktur. Efter P2-korrigeringen är huvudproportionerna sammanhållna. Ingen horisontell överströmning observerades vid 390 px: clientWidth och scrollWidth var båda 390. Beständiga navigationsknappar förblir tillgängliga.
- **Färger:** mörkgrön primärfärg, varm ljus bakgrund och salviagrönt bildlås. Mörkt tema använder egna bakgrunds- och textfärger. Låst och upplåst tillstånd skiljs också med text och ikoner.
- **Bildkvalitet och ikoner:** Phosphor-ikoner används genomgående. Bilder visas från dekrypterade Blob-URL:er, med proportioner bevarade i helskärmsvyn. Kameraytan är dynamisk och fick därför inget genererat bakgrundsfoto. Låst läge innehåller bara låssymboler, inga förhandsvisningar eller suddade privata bilder.
- **Copy:** svenska texter, korrekta tecken i QR-innehåll, svenska datum, tydliga reservvägar utan kamera och begripliga fel vid fel kod. Ingen teknik för databasimplementation läcker in i huvudflödet.

## Funktionell webbläsarkontroll

Genomfört i den renderade produktionsversionen:

- Manuell kod med inledande nollor → skapa post → lägg till bild och eget textfält → spara.
- Lämna posten → öppna den från Databas → verifiera att antalet synliga sparade bilder är 0.
- Fel kod avvisas. Rätt kod visar bilden igen. Explicit Lås bilderna gör antalet synliga bilder till 0.
- EAN-13 lästes från `test-fixtures/ean13.png` i mobilvyn och öppnade samma sparade post och bild.
- QR lästes från `test-fixtures/qr.png`; det avkodade innehållet `CodeMemory QR – åäö` visades korrekt.
- Fritextsökning, kategori, sortering, historik och temaväxling kontrollerades.
- ZIP exporterades genom filhämtning och importerades genom appens filväljare med bekräftelse. Importen rapporterade 1 post och gav inga dubbletter.
- En ny appversion upptäcktes och installerades genom PWA-flödet. Den tidigare posten och bilden bevarades.
- Previewservern stoppades. Appen laddades om från service workern, posten hittades och bilden öppnades med rätt kod utan fungerande webbserver.
- Konsolen kontrollerades: inga applikationsfel observerades.
- Lint, TypeScript och 18 automatiska tester passerade. `npm audit`: 0 sårbarheter.

## Gränser och kvarvarande kontroller

Fysisk kamerafokusering, ficklampa, faktisk vibration och installation på en riktig iPhone/Android har inte kunnat verifieras med den här datorns kamerahårdvara. Avkodning har testats med verkliga bildfiler både automatiskt och genom gränssnittet; det är inte ett fysiskt kameratest. Anpassad domän och HTTPS är separata driftskontroller och kräver korrekt DNS.

## Implementationschecklista

- [x] Desktop- och mobilstruktur granskad.
- [x] Rubrik- och kameraproportioner korrigerade och granskade igen.
- [x] Bildlås utan förhandsvisningar och med riktig kryptering verifierat.
- [x] Huvudflöden, reservvägar, offline och uppdatering verifierade.
- [x] Inga kvarvarande P0/P1/P2-fynd i den verifierade layouten eller huvudflödet.

final result: passed
