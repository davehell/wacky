# Divoká kola

Arkádové 3D závody motokár se zvířecími jezdci přímo v prohlížeči. Volně inspirováno DOSovou hrou
Wacky Wheels (1994), ale s moderní grafikou, která vypadá dobře i na velkém monitoru.

Veškerá grafika i zvuk se generují v kódu — žádné obrázky ani nahrávky.

## Spuštění

```
npm install
npm run dev
```

Pak otevři adresu, kterou Vite vypíše (standardně http://localhost:5188).

`npm run build` vytvoří statickou verzi ve složce `dist/`, kterou lze nahrát na jakýkoli hosting
(třeba GitHub Pages).

## Co ve hře je

- šest jezdců — žralok, krokodýl, jelen, nosorožec, zajíček a delfín (bez jmen, poznáš je podle tváře), každý s jinou rychlostí,
  zrychlením a ovládáním
- šest tratí na tři kola proti pěti soupeřům: Slunečný okruh, Zasněžené údolí s kluzkým ledem
  a sněžením, Pouštní kaňon s písečnými závějemi, které brzdí, Palmový ostrov s loužemi mořské vody,
  Měsíční základna, kde se skáče vysoko a daleko a na silnici jsou turbo pásy, a Veselé město
  s drncavou dlažbou z kočičích hlav
- realistická příroda, zvířátka zůstávají kreslená: na Slunečném okruhu hory, listnaté i jehličnaté stromy
  a tráva s květinami ve větru, v Zasněženém údolí štíty, smrky pod sněhem, ojíněné břízy a led,
  v Pouštním kaňonu vrstvené skalní stěny, kaktusy a písek zvlněný větrem, na Palmovém ostrově moře
  s vlnami a pěnou, palmy, pláže a kouřící sopka, na Měsíci krátery, hvězdy a Země na obloze,
  ve městě barevné domy s obchody, mrakodrapy, parky s fontánami a radnice s hodinami,
  které ukazují skutečný čas
- lesklé motokáry, od kol létá prach, sníh nebo kouř a zůstávají za nimi stopy
- tribuna s mávajícími diváky, vlajky, stany a balóny; na loukách ovečky a motýli, na zamrzlém rybníku
  bruslí tučňáci, v poušti se kutálejí suché keře, na ostrově cupitají krabi a z moře vyskakují delfíni,
  na Měsíci mávají z kráterů mimozemšťánci, jezdí vozítka a startuje raketa,
  ve městě jezdí tramvaje a točí se ruské kolo
- denní doba: den, nebo podvečer s lampami, reflektory, rozsvícenými okny ve městě a nad Zasněženým údolím polární září,
  na ostrově pochodně, světlušky a světlo majáku
- skoky přes můstky na každé trati (po dopadu malé turbo) a hliněná zkratka se seníky, která
  se vyplatí hlavně s turbem
- pohár: všechny tratě za sebou, body za umístění (10, 8, 6, 4, 2, 1) a zlatý, stříbrný
  nebo bronzový pohár na konci
- jezdci reagují pohybem hlavy: střelec se zaraduje, soupeř, který tě předjede, se
  ohlédne a zamává, a ten, koho předjedeš, se zarazí
- zasaženému jezdci chvíli krouží kolem hlavy hvězdičky; když zasáhnou tebe, obraz se zatřese
  a zakolébá a tablet krátce zavibruje
- v cíli pódium pro první tři: každé zvíře slaví po svém, padají konfety a vítěz poháru dostane
  zlatý pohár
- v posledním kole zamává uprostřed obrazovky šachovnicová vlajka (hra se obejde bez čtení)
- drift s turbem (modré a oranžové jiskry)
- raketový start: zmáčkni plyn těsně před startem, když svítí číslo 1; na dotykové obrazovce a v dětském režimu,
  kde jede plyn sám, místo toho ťukni na střelbu
- ježci na trati jako v původní hře: přejetím je sebereš (až 10) a pak je házíš — kutálí se za soupeřem
  před tebou; každý ježek zrovna něco dělá (sedí na záchodě, čte noviny, spí, hraje na kytaru…)
  a činnosti se střídají
- krabice s otazníkem: oheň (tři ohnivé koule), zmrzlina (past na trati), turbo, bublina (ochrání
  před jedním zásahem), magnet (přitáhne ježky z okolí) a mráček (doletí k vedoucímu jezdci
  a chvíli na něj prší, takže zpomalí)
- třídy 50 / 100 / 150 cc a dětský režim, minimapa, osobní rekordy
- syntetizovaný zvuk motoru s řazením, motory soupeřů s dopplerovým efektem
- veselá hudba v menu a na pódiu, která se skládá přímo ve hře: hlavní motiv zůstává a prostřední
  část se při každém opakování trochu obmění; během jízdy hudba nehraje
- ovládání klávesnicí, gamepadem i dotykem; na dotykové obrazovce ukazuje tlačítko střelby, co vystřelí:
  věc z krabice (tlačítko je pak červené), jinak ježka

## Ovládání

| Klávesa              | Akce                                                        |
| -------------------- | ----------------------------------------------------------- |
| ← → / A D            | zatáčení                                                    |
| ↑ ↓ / W S            | plyn, brzda (v dětském režimu jede plyn sám)                |
| Mezerník / Ctrl      | střelba: nejdřív věc z krabice, jinak ježek                 |
| Shift                | drift — drž v zatáčce, puštěním získáš turbo                |
| Esc                  | pauza                                                       |
| M                    | zvuk zapnout / vypnout                                      |
| H                    | hudbu zapnout / vypnout                                     |

Gamepad: RT plyn, LT brzda, RB drift, X nebo Y střelba, Start pauza.

V menu, v pauze a ve výsledcích se vybírá šipkami, křížkem nebo páčkou a potvrzuje klávesou Enter,
mezerníkem nebo tlačítkem A. Jezdec, trať i režim se přepnou hned při pohybu do strany.

**Dětský režim** (volba v menu): plyn jede sám, řízení je pomalé a plynulé a jemně drží motokáru
na silnici, soupeři jsou pomalejší. Na dotykové obrazovce zůstanou jen tři velká tlačítka:
doleva, doprava a střílej.

## Nápady na další práci

- split-screen pro dva hráče
- mód „Shoot the Duck“ z původní hry
- chytřejší soupeři, kteří se vyhýbají pastím
