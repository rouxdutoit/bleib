// bleib's own German words for the passphrase it suggests: 4,096 common, everyday words of 3 to 8 plain lowercase
// letters, umlauts written ae/oe/ue and ß as ss, so any keyboard can type them. Written for bleib (nothing downloaded),
// checked against the German Hunspell word list and kept free of offensive, sad, violent, medical, sexual, religious and
// political words and brand names. No word appears in the English list, so the two never share a word that reads
// differently in each. 4,096 = 2^12, so each word adds 12 bits and six words give 72 bits.
export const germanWords = `
aal abakus abbiegen abbild abend abendrot abfahrt abflug abfolge abholen ablage ablauf ablesen abreise absatz absender
abstand abteil abwasch abzweig achse acht achteck achtel achtsam achtzehn achtzig acker ackern adler adresse adrett
aehnlich aehre aermel affe agil ahorn akazie akkord akku akkurat akrobat aktiv akustik akzent alge allee allerlei
alltag alm almanach alpaka alpin alt altrosa amboss ameise ammer ampel amsel amuesant amulett ananas anbau anblick
andenken anfahrt anfang angeln angenehm anhalter anhoehe anis anker ankern ankertau ankunft anlage anlauf anmut
anmutig annahme anpfiff anrede anreise anrichte anruf anrufen ansage ansicht anstrich antenne antilope antlitz antwort
anwesen anzahl anzug apfel apfelmus apfeltee aprikose april aquarell arbeit arbeiten archiv areal arie arkade arktis
armatur arnika aroma artig artikel artistik asphalt aspik ast astloch atelier atem athlet atlantik atmen aue auerhahn
auerhuhn aufbau aufblick aufgabe aufgang aufguss auflauf aufstieg auftakt auftrag auftritt aufwind aufzug auge aula
ausblick ausdauer ausdruck ausflug ausgang ausguck aushang auslese ausruf aussaat aussage aussicht auster auswahl
ausweg auszeit autobahn autor auwald auwiese azalee azurblau bach bachbett bachlauf bachufer backen backform backofen
badehose badeort badesee badetag badetuch baecker baer bagger baggern bahn bahnhof baiser balken balkon ballade
ballett ballon bambus banane bankett barfuss bariton barock barsch bart basar bast basteln bastkorb bastler batist bau
bauch bauchig bauen bauer bauklotz baum baumeln baumhaus bausch beachten becher becken bedacht bedanken beere begabt
begegnen beginn beginnen behaende behutsam beilage bein beiname beispiel beistand beitrag beiwagen bekannt belag beleg
beliebt bellen bemalen benzin bequem beraten bereit berg bergab bergauf bergbach bergbahn bergdorf bergfest berghang
bergig bergkamm bergluft bergpfad bergsee bergwald bergwelt bergwerk bericht beruehmt beruf besen besser besteck
bestzeit besuch besuchen besucher beton bett beugen beutel bewegen bewohner bezahlen biber biegen biegsam biene bieten
bilanz bild bildband bilden bildhaft billard billig binden binse biotop birke birkhahn birkhuhn birnbaum birne biskuit
bisschen bissen bitte bitter biwak blaeser blank blass blatt blau blaugrau blauwal blech bleiben bleich blick blicken
blinken blinker blinzeln blitzen blond blubbern bluehen bluete blume blumig bluse boccia bock boden bogen bohne
bohnern bohren bohrer boje bolzen bommel bonbon bonobo bonsai bord borke borste borte boskop bote bottich bouillon
brache braeune brandung braten bratling bratsche brauch brauchen braue brauen braun brause brausen braut brav bravour
brei breit breite bremse bremsen brett brezel brikett brillant brille bringen brise brocken brodeln broesel brokat
brokkoli brosche brot brotdose brotkorb brotlaib brotteig brotzeit bruder bruecke bruehe bruenett brueten brummen
brummer brummig brunnen brutto brutzeln bub buch buche buchen buchfink bucht buckel buddeln bude buefett bueffel
buegel buegeln buehne buendel buendig buero buerste buersten bueschel bueste bukett bulette bullauge bumerang bummel
bummeln bundhose bungalow bunt bussard camping cembalo chanson charmant charme chemie chor chrom chronik clou couscous
creme dach dachs dachsbau dackel dahlie damast damm dampf dampfbad dampfen dampfer dampflok dank dankbar danken dasein
datei daten dattel dauer dauern daumen daune debuet decke deckel decken deftig dehnbar dehnen deich deichsel dekade
dekor delfin delikat delle denken denker denkmal derb detektiv deuten deutlich dezent dezimal diagramm dialekt diamant
dicht dichter dickicht diele dienen dienst dienstag diesig dinkel diplom direkt dirigent dirndl diskret diskus distel
diwan docht dogge dohle dolde dompfaff donner donnern doppel doppelt dorade dorf dorfbach dorffest dorn dornig dorsch
dotter dozent drache drachen draengen draht drahtig drall drang draussen drehen drei dreieck dreifach dreimal dreirad
dreissig dreizehn dressur dribbeln driften dritt drittel drollig dromedar drossel druck drucken drucker drueben
druecken dudeln duebel duene duenger duenn duensten duenung duese duett duft duften duftig dulden dunkel dunst dunstig
durch durst durstig dusche duschen dutzend duzen dynamik dynamo ebbe eben ebene ebenholz ebenso echt echtzeit ecke
eckig edel efeu efeulaub effekt egal egge ehrgeiz ehrlich eibe eichbaum eiche eichel eichen eichhorn eidechse eidotter
eifer eifrig eigelb eigen eiklar eiland eilen eilig eimer einband einblick eindruck einfach einfahrt einfall eingang
einhorn einig einkauf einklang einladen einlage einlass einmal einrad einsatz einsicht einstieg eintopf eintrag
eintritt einzahl einzeln einzig eis eisbaer eisbahn eisberg eisblau eisblume eischnee eiscreme eisdecke eisdiele eisen
eisern eisig eiskalt eiskugel eismeer eistee eisvogel eiszeit eiweiss elan elch elefant eleganz elfchen elfe ellbogen
elsbeere elster eltern emaille emsig ende endivie endlich endreim eng enge enkel enorm ente entlein enzian epoche epos
erbse erdball erdbeere erde erdig erdkunde erdnuss erdreich erfinden erfinder erfolg erfreuen ergiebig erhaben
erhellen erholen erholsam erker erkunden erle erleben erlebnis erlernen erlesen ernte ernten erpel erst erstens
erstmals ertrag erwachen erwarten erz esche esel eselsohr eskapade espe essen essenz essig estragon etage etappe
etikett etuede etui eule ewig exakt exempel exot exotisch experte exquisit extrakt fabel fabrik facette fach fachlich
fackel faden faecher faedeln faehig faehre faehrte faellig faenger faerben faerber fahl fahrbar fahren fahrer fahrrad
fahrt fahrzeit fahrzeug faible faktor falke falkner falte falten faltig falz famos fangen fantasie farbe farbecht
farbfilm farbig farblos farbton farbtopf farn fasan fasching faser fasnacht fassade fassen fauchen faultier favorit
faxen fazit februar feder federhut federn feenhaft fegen feier feiern feige feile feilen fein feld feldhase feldmaus
feldrain feldweg fels felsen felsig fenchel fennek fenster ferien ferkel fernab ferse fertig fesch fest festlich
festmahl festsaal festtag festzelt festzug fetzig feucht feuer feuerrot feurig fiaker fibel fichte fiedel fiedeln
figur filiale filigran filmen filz filzig finden findig findling fink finnwal finte firma firn firnis fisch fischen
fixstern flach flachs flackern fladen flaeche flakon flamme flanell flaneur flanke flasche flattern flaum flaumig
flaute flechte flechten fleck flecken fleckig fleiss fleissig flicken flieder fliege fliegen flieger fliese fliessen
flimmern flink flitzen flitzer flocke flockig floete floeten floetist flosse flott flotte fluegel fluegge fluessig
flug flughund flugs flugzeug flunder flunkern flur fluss flut foehn foehre foerde foerdern foerster fohlen fokus folge
folgen folgsam folie fondue fontaene foppen forelle formel formen forsch forschen forscher forst fortan foto fotogen
fotograf foxtrott fracht frachter frack frage fragen fragil frech frei freigabe freitag freizeit freske freudig freuen
freund friede frieden frisch frische friseur frisur froh frohsinn frosch frostig frucht frueh fuchs fuchsbau fuchsie
fuchsrot fuder fuehlen fuehler fuehren fuellen fueller fuellig fuendig fuenf fuenfeck fuenfmal fuenftel fuenfzig
fuhrmann fuhrwerk fundus funke funkeln funken furche furios furnier furt fuss fussbad fussball fussweg futter futtern
gabel gackern gaehnen gaemse gaengig gaertner gaffel gala galant galaxie galerie galopp gamasche gams gamsbock gans
ganz garant garbe gardine garn garnele garten gasse gast gastlich gastmahl gattung gaube gaudi gaukler gaumen gebaeck
geben gebinde gebirge geborgen gedanke gedeck gedeihen gedicht gediegen geduld geduldig gefaelle gefaess gefieder
gefilde gefuehl gegend gehalt gehege geheim gehen gehoeft gehoer gehrock gehstock geier geige geigen gelassen gelaunt
gelb geld gelee gelehrig gelenkig gelingen gemach gemaelde gemuese gemuet genau genug genuss gepaeck gepard gerade
geranie gerbera gerecht gering gern gerste gesamt gesang geschenk geschick geschirr gesellig gesims gespann gespuer
gestalt gesteck gestern gestik gestirn gestuet gesund gesunden getier getraenk getreide getreu gewand gewandt gewebe
gewinn gewinnen gewinner gewiss gewitzt gewohnt gewuerz geysir gezweig giebel giessen gimpel ginster gipfel gips
girlande girlitz gischt gitarre gitter gladiole glaenzen glaesern glaetten glanz glas glasdach glasig glasklar
glastuer glasur glasvase glatt glatteis gleich gleis gleiten gleiter glimmen glitzer glitzern globus glocke glossar
glucke glueck gluecken gluehen glyzinie gnom gobelin goennen goenner gokart goldader goldgelb goldig goldring gondel
gotik gracht grafik grafisch granit gras grasen grashalm grasland grat grau graubrot graugans graupe graupel grauwal
gravur grazil grazioes greifen griess griff griffel griffig grill grillen grindwal grinsen grob groschen grotte
gruebeln gruen gruenden gruender gruenen gruessen gruetze grummeln grund grunzen gruppe gruss guave gucken gueltig
guenstig guertel guete guetig gulasch gummi gunst gurke gurren gurt guss gut guthaben haar haarband haarig habicht
haecksel haeher haekeln haelfte haemmern haengen haeschen haeufig hafen hafer hagedorn hagel hahn hai hain halb
halbmond halbrund halbvoll halde halfter hallen hallig hallo halm halma hals halsband haltbar halten hampeln hamstern
handball handeln handfest handlich handtuch handvoll handwerk handzahm hangeln hantel haptik harfe harfner harlekin
harmlos harmonie hart harz harzig hase hasel hasenohr haspel hastig haube hauch hauchen haufen haus hausboot hausdach
hausen hausflur haushoch hausmaus hausrat haustuer haut hautnah haxe hazienda hebel heben hecht hecke hefe hefeteig
hefezopf heft heften hefter heftig heide heidehof heikel heilbutt heimelig heimisch heimweg heiss heissen heiter
heizen heizer hektar held helfen helfer hellblau hellgelb hellgrau hellrot hellwach hemd henkel henne herberge herbst
hering herkunft hermelin herold herrlich herz herzhaft herzig herzlich heu heublume heuboden heuernte heugabel
heupferd heustock heute heutig heuwagen hibiskus hiesig hilfe himbeere himmel hinblick hinfahrt hinflug hinrunde
hinweg hinweis hirsch hirse hirte hitze hobel hobeln hoch hocker hoechst hoeflich hoehe hoehle hoeren hoerer hof
hoffen hoffest hofhund hofladen hoftor hohl hohlweg holen holm holpern holunder holz holzbank holzboot holzfass
holzhaus holzig holzofen holzspan holzsteg holzzaun honig honigtau hopfen hoppeln hopsen horchen horizont hornisse
hornklee hort huebsch huegel huelle huelse huene huepfen huepfer huerde hueten hueter huette hummel hummer humpen
humus hurtig idee igel igelchen iglu ikebana ilex iltis imbiss imker imkerei imme immens immer imposant ingwer inhaber
inhalt innen innig insel instinkt intakt intarsie inventar irden irrlicht irrwisch isomatte jacht jacke jackett jaeten
jahr jahrgang jalousie januar jasmin jaspis jauchzen jause jawort jodeln jodler joggen joghurt jolle jongleur joppe
jubel jubeln jubilar juli jung junge juni jurte juwel juwelier jux kabel kabeljau kabine kachel kaefer kaelte kaemmen
kaenguru kaese kaeserei kaeufer kaffee kahn kaiman kajak kajuete kakadu kakao kakapo kaki kaktus kalb kalender
kalesche kalt kamel kamelie kamera kamille kamin kamm kammer kanal kandis kanister kanne kante kantholz kantig kantine
kanu kanute kap kapitaen kapitel kapitell kappe kapsel kapuze karacho karaffe karamell karawane kardamom karg karneol
karneval karo karohemd karotte karpfen karre karren karte kartei karton kasack kaschmir kaskade kasper kasperle kasse
kassette kastanie kasten kater kattun katze kauen kauf kaufen kaugummi kauz kauzig kavalier kaviar kefir kegel kegeln
kegler kehren kehrreim keim keimen keimling keks kelch kelim kelle keller kellner keltern kemenate kennen kenner
keramik kerbel kern kernig kerze kescher kessel kette kichern kicken kiebitz kiefer kiemen kienspan kies kiesbank
kiesel kiesufer kiesweg kiez kinn kinnbart kino kipferl kippe kippen kirmes kirsche kissen kiste kitt kittel kitz
kitzeln klacks kladde klafter klamauk klamm klampfe klang klappe klappen klappern klapprad klar klarheit klartext
klasse klassik klatsch klavier kleben kleber klecks klecksen klee kleefeld kleiber kleid kleiden kleidsam kleie klein
kleinod kleister klematis klemme klempner klepper klettern klezmer klicken klicker kliff klima klimbim klimpern
klingel klingeln klingen klinke klinker klippe klirren kloeppel klopfen kloss klub klug klugheit klumpen knabbern
knacken knaeuel knall knallrot knapp knarren knarzen knattern knauf kneten knick knicks knie knien knifflig knipsen
knirps knistern knittern knobeln knoedel knoepfen knolle knopf knospe knoten knubbel knuellen knuepfen knuffen knurren
knuspern kobalt kobold kochbuch kochen kocher kochtopf koecheln koecher koeder koennen koenner koerner koernig koffer
kogge kohl kohle kohlkopf kohlrabe kohlrabi koje kokon kokos kolben kolibri kolkrabe komet komfort komik komiker
komisch komma kommen kommode kompakt kompass kompost kompott konditor kondor konfekt konfetti konifere konkav konkret
konsole kontakt konto kontrast kontur konvex konzept konzert kopf kopie kopieren koppel koralle korb korbball kordel
kork korken kormoran korn kornett kornfeld korrekt korridor kosmos kost kostbar kosten kostuem krabbe krabbeln
kraeftig kraehe kraehen kraemer kraeuter kraft kragen krake krakel kralle kram kramen kran kranich kranz krapfen
krater kratzen kraul kraulen kraus kraut krawatte kreativ kreide kreis kreisel kreiseln kreisen krempe krepp kresse
kribbeln kricket kringel kristall kritzeln kroete krokant krokette krokodil krokus krone kross kruemel krug krume
kruste kuchen kuckuck kueche kuefer kuehl kuehlen kuehler kuehn kueken kuemmel kuenftig kuer kuerbis kuerzel kuerzen
kuessen kueste kufe kugel kugeln kuh kuhle kuhmilch kuhstall kuhweide kulant kuli kulisse kullern kultur kumpel
kumulus kunde kundig kunst kupfer kupfern kuppe kuppel kurbel kurier kurios kurkuma kurs kursiv kurve kurvig kurz
kuscheln kusine kuss kutsche kutscher kutter kuvert laben lachen lacher lachs lack laden laecheln laenge laengs
laerche laessig laeufer laeuten lage lagern lagune laib laken lakritze lamelle lametta lamm lammfell lampe lampion
landen lang langmut langsam languste lappen lasagne lasso lasur laterne lattich latz latzhose lau laub laubbaum laube
laubwald lauch lauf laufen laufrad laune launig lausbub lauschen lauschig laut lauten lautlos lauwarm lavafeld
lavendel leben lebendig lebhaft lecker leckerei leder ledern legen legende leguan lehm lehmig lehne lehnen lehre
lehren lehrer lehrling leicht leier leihen leim leimen leine leinen leinpfad leinsaat leintuch leinwand leise leiste
leisten leiten leiter lektion lektor lektuere lenken lenker lenz lerche lernen lesart lese lesebuch lesen leser
leuchte leuchten leuchter leute levkoje lexikon liane libelle licht lichten lichtung lieb liebe lieben lieblich
liebling lied liedgut liedtext liefern liegen lila lilie limette limonade limone linde lindern lindwurm lineal linie
links linoleum linse linzer lippe lispeln listig litschi litze lizenz lob loben lobrede lochen locher locken lockern
lockig loden lodern loeblich loeffel loeffeln loesbar loesen loeten loewe logbuch loggia logik logisch lohn lohnen
loipe lokal lorbeer lotos lotse lotsen luchs lueften luefter luester luft luftig luftikus lugen lunapark lunte lupe
lupfen lupine lustig lutschen lutscher luv luvseite luxus luzerne lyrik lyrisch machart machen macher maeander
maechtig maedchen maehen maeher maehne maerchen maerz maessig maezen magazin magie magier magisch magnolie mahagoni
mahd mahl mahlen mahlwerk mahlzeit mai maibaum mais maisbrot maisfeld maiskorn maismehl majolika majoran makake
makellos makramee makrele makrone malachit malbuch malen maler malerei malkunst malkurs malstift malve malz mammut
mampfen manchmal mandel manege mangold manguste manier maniok manko mansarde mantel manuell mappe marabu maracuja
marder marille maritim markant markise markt markttag marmor marone maroni marotte marstall masche maske massiv
massvoll matetee matinee matjes matratze matrose matsch matschig matt mattgelb mattglas mauer mauern maulwurf maurer
maus mausgrau mausloch mechanik meckern medaille meer meerblau meereis meerenge meersalz mehl mehlig mehlsack mehr
mehrfach meierei meierhof meile meise meissel meist meister meistern melden melisse melken melker melodie melone menge
mengen menhir menue menuett mergel merken merkmal messen metall metapher methode metrik metrisch metronom mezzanin
miauen mieder miete mieten mieter mikado mikrofon milan milch milchkuh mimik mimose minder miniatur minze mischen
mischer mispel mistel mistral mithilfe mittag mitte mittel mittig mittwoch mixen mixtur mobiliar modell moderat
modisch modul moebel moegen moeglich moehre moerser moertel moewe mohair mohn mohnfeld mohnkorn mohnzopf mokassin
mokka molch molke moll monat mond mondaen mondhell monokel montag monteur montur moor moos moosrose mops morchel
morelle morgen morgige mosaik moskito motiv motte muecke muede muehelos muehle muehlrad muehsam muemmeln muenze muerbe
muesli muetze mufflon mulde muli mund mundvoll munter muntjak muraene murmel murmeln mus muschel musik musikant
musiker musisch muskat musse musselin muster mustern mut mutig mutter myrte nabe nachbar nachbau nachhall nachname
nachsaat nacht nachtrag nachts nachtzug nachwort nacken nadel naehe naehen naehren nagel nagelneu nagen nager nagetier
nagezahn nah nahbar nahrhaft nahsicht naht nahtlos naiv namen namhaft nandu napf napfpilz narwal narzisse naschen
nascher nase nashorn nass nassreis natron natur naturell nautik nautisch nebel neben nebenan nebenbei neblig necken
neckerei neffe nehmen nehrung neigen nektar nelke nennen nenner nessel nestbau nesteln nett netto netz neu neuartig
neuheit neulich neuling neumond neun neunmal neunzehn neunzig neuzeit nichte nicken niedlich nieseln niete nieten
nilgans nilpferd nippen nippes nische nistbaum nisten niveau nixe nockerl noetig nomade nord norden notiz novum nudel
nugat nummer nuss nussbaum nussecke nusskern nussoel nutzen nutzer oase obacht obhut objekt obst obstbaum obstkorb
obstsaft ocker oeffnen oeffner oeko oelig oertlich oese ofen ofenbank offen oft ohr oktober oliv oma omelett onkel opa
oper operette optik optiker optisch orchidee ordnen ordner orgel orkan ort ost osten ostwind ozean ozon paar pacht
pachten packen paddel paddeln paella paket palast palaver palme paneel panne papagei papier pappe pappel parat parfuem
parkbank parken parkett parmesan parterre passend pastete pauke pauken pavian pavillon pegel peilen pelikan pellen
pelz pendel pendeln perfekt perle perlen pesto pfad pfahl pfanne pfau pfeffer pfeifen pfeiler pfennig pferd pfiff
pfiffig pfirsich pflanze pflanzen pflaster pflaume pflege pflegen pflock pfluegen pflug pforte pfosten pfote pfropfen
pfund picken picknick piekfein piepen piepsen pikant pilz pilzkorb pinguin pinie pinne pinnwand pinsel pinseln
pinzette pirol pistazie piste plakat planen planer planke plankton planvoll plappern plastik platin platine platt
platte platz plaudern plausch pluesch pochen podest poesie poetisch pointe pokal polenta polieren politur polster
polstern poltern ponton poppig populaer porree portier porto portraet posaune posieren positiv posten pottwal pracht
praegen praemie praerie praesent praezise prall prallen prangen prasseln praxis preis prickeln priel prima primel
prinzip privat probe proben produkt profi profil projekt prosa prospekt proviant provinz prozent pruefen pruefer prunk
pudel puder pudern pueree pulli pullover pult pulver pumpe pumpen punkt puppe pur purpur purzeln pusten pute putzen
putzig pyramide quader quadrat qualle quark quartett quartier quarz quatsch quelle quer quieken quirl quirlig quitte
rabatt rabe rad radeln radieren radkappe radler radtour radweg raeder raetsel raetseln raeumen ragout rahm rahmen
rakete rampe rand randvoll rang ranke ranken ranzen raps rar raritaet rasant rasch rascheln rasen rasieren rast rasten
raten ratgeber rathaus ratsam rau raum raunen raupe raureif rauschen rebe rebhuhn rechen rechnen rechner rechteck reck
recken rede reden redlich redner redselig reeder referat regatta regel regeln regen regentag regie regler regnen reh
rehbock rehkitz reibe reiben reichen reichtum reif reifen reigen reihe reihen reiher reihum reim reimen rein reinheit
reinigen reis reise reisen reisig reiten reiter reiz reizen reizend reizvoll reklame rekord rektor relais relativ
reling rennen renner rentier replik reptil residenz resolut respekt restlich resultat rettich revier rezept rhetorik
richten richtig riechen ried riegel riemen riese rieseln riesig rille rinde ringel ringen ringsum rinne rinnsal rippe
risotto ritzen robbe roboter rochen rodeln roehre roesten roetlich roggen rohr rolle rollen rollo romanze rosa rosarot
rosen rosenoel rosenrot rosette rosig rosine rosmarin rotblond rotbraun rotbuche rotfuchs rotieren rotkohl rotkraut
rotwild roulade rubbeln rubin rubrik ruck rucksack rucola rudel ruder rudern ruebe ruecken rueckweg ruehrei ruestig
ruetteln ruf rufen ruhe ruhen ruhig ruhm rumpeln rund runde runden rundlich rundum runter rupfen rustikal rutsch
rutsche rutschen rutschig saal saat saatgut sache sachlich sacht saeen saege saegen saemig saenfte saenger saeubern
saeule saeumen saeuseln safran saft saftig sagen sahne sahnig saison saite sakko salat salbei salto salz salzen salzig
salzkorn salzsee samen sammeln sammler samstag samt sandale sandbank sandburg sandig sandkorn sanduhr sandweg sanft
sanftmut saphir sardelle satt sattel sattler satz sauber sauer saum sauna sausen savanne saxofon scampi schach
schaelen schaerpe schaf schaffen schal schale schall schalten schalter schar scharf schatten schattig schatz schau
schauen schauer schaufel schaukel schaum schaumig scheibe schein scheinen scheitel schelm schemel schenken schere
scherz scherzen scheu scheune schicht schick schicken schieben schiefer schiene schiff schild schilf schimmer schindel
schinken schippe schirm schlaf schlafen schlau schlauch schlaufe schlehe schleier schleife schleuse schlicht schliff
schloss schlucht schluck schmal schmand schmaus schmied schmiede schmuck schmusen schnabel schnecke schnee schneeig
schneide schneien schneise schnell schnitt schnur schober schoen scholle schonen schoner schopf schorle schote
schotter schraeg schrank schraube schrift schritt schub schubsen schueler schuerze schuh schulbus schule schulhof
schultag schulter schulweg schuppe schuppen schuster schutz schwalbe schwamm schwan schwarm schwarz schwatz schweben
schweif schwung sechs sechseck sechsmal sechzehn sechzig seeadler seebad seeblick seefahrt seefest seegang seegras
seehafen seehund seeigel seekuh seelachs seeluft seemeile seerose seestern seetang seeufer seevogel seeweg seezunge
segel segeln segler sehen sehnen sehr seide seiden seidig seife seil seite seitlich sekunde selbst sellerie selten
seltsam semmel senden senf senke senken senner sensibel sequenz serie serioes sesam sessel sesshaft setzen setzling
sichel sicher sicht sichten sickern sieb sieben siebtel siebzehn siebzig siedeln sieden siegel silbe silber silbern
simpel sinfonie singen singsang sinken sinnbild sinnig sinnvoll sippe sirene sirup sitte sittich sitz sitzen skala
skizze skulptur smaragd sobald socke sockel sofort sogar sohle sohn soja solist sommer sonate sonde sonett sonne
sonnig sonntag sonor sopran sorgfalt sorglos sorgsam sorte sosse spachtel spaehen spaene spaet spaetzle spagat spalier
spalt spalten spange spann spannen spannend sparen spargel sparsam spass spassig spaten spatz specht speiche speicher
speise speisen spektrum spende spenden sperber sperling sperrig spezial speziell sphaere spiegel spiel spielen spieler
spinat spindel spinett spinne spinnen spinnrad spirale spitz spitze spitzer spitzig splitt spontan sportler sprache
sprechen sprecher spreu springen springer sprinten spritzig spross spruch sprudel sprudeln spruehen sprung spuelen
spueren spuk spule spulen spur spuren spurt spurten sputen stabil stachel stadion stadt staffel stamm stammeln
stampfen standort standuhr stange stanzen stapel stapeln stapfen stark starten statik stativ statt statur stau staub
staubig staude staunen stausee stechen stecken stecker steg stegreif stehen steig steigen steil stein steinern
steingut steinig steinweg stelle stellen stelzen stemmen stempel steppen stetig stets steuer steuern sticken stiefel
stiege stiel stier stift stiften stil stilecht stille stillen stilvoll stimme stimmen stimmig stirn stochern stocken
stoebern stoepsel stoff stollen stolpern stolz stopfen stopp stoppel stoppen stoppuhr storch stottern straehne straff
strahl strahlen stramm strand strang strasse strauch strauss streben strecke strecken streich streifen streifig streng
streuen streusel strich strick stricker strikt stroemen stroh strohhut strom strudel struktur strumpf stube studie
studium stueck stuelpen stuermen stuetze stuetzen stufe stuhl stulle stumm stummel stumpf stunde stupsen stur sturm
stute stutzen subtil suche suchen sucher sueden suedlich sueffig suelze suess suessen summe summen sumpf sumpfig suppe
surfen surren swingen szene szenerie tabelle tablett tadellos taeglich taenzeln taenzer taetig tafel tagaus tagebuch
tagelang tagen taghell tagtraum taifun taiga taille takt taktfest taktvoll tal taler talfahrt talg talsohle tamburin
tanken tanne tante tanz tanzen tanzfest tanzsaal tapete tapfer tappen tapsig tarif tarnen tasche tasse tastatur tasten
tastsinn tatze tau taube tauchen taucher tauen taugen tauglich taumeln tausch tauschen tausend tauwerk technik teckel
tee teeblatt teedose teeglas teehaus teekanne teelicht teer teesieb teetasse teezeit teich teig teigig teil teilbar
teilchen teilen teint telefon teleskop tendenz tenne teppich termin terrasse terrier terrine terz testen teuer texter
textil textur theke thema theorie therme thermik thymian ticken tief tiefblau tiegel tierpark tilgen tinte tipp tippen
tisch tischler titel toasten toben tochter toene toenen toenern toepfer toepfern toleranz tomate tombola tonlos tonne
topas topf topfit tor torbogen torte tosen tournee trab traben traber tracht traeger traenken traeumen traeumer
tragbar trage tragen traktor trampeln trapez traube trauen traulich traum trecker treffen treffer treiben trennen
trense treppe tresen tresor treten treu tribuene trichter trikot triller trillern trimmen trinken triole trippeln
trocken trocknen trockner troedeln trog trolley trommel trommeln trompete tropen tropfen tropisch trotten trubel
trudeln trueffel truhe truthahn tuch tuechtig tuefteln tueftler tuell tuemmler tuempel tuepfel tuer tuerkis tuete tuff
tulpe tummeln tunika tunken tupfen tupfer turm turmhoch turmuhr turnen turnier turteln tuscheln tuten typisch ueben
ueber ueberall ueblich ueppig ufer uferweg uhr uhrwerk uhrzeit uhu ulk ulkig ulme umbau umfang umfeld umfrage umgang
umhang umkreis umland umlauf umlaut umluft umrahmen umriss umrunden umschau umsicht umsonst umstand umtausch umweg
umwelt umzug unikat unikum unisono unkraut uralt urbild urenkel urform urig urknall urkraft urkunde urlaub urlauber
ursprung urstoff urtext urwald urzeit usus utopie vagabund vakuum vanille variante vater veilchen vektor velours
ventil verbund verein verkauf verlag verlauf vers versand versfuss versiert versmass verstand versteck vertrag
vertraut verwandt verwegen verwoben vetter viadukt vieh viel vieleck vielfach vielfalt vier viereck vierfach viermal
viertel vierzehn vierzig violett violine virtuell virtuos visite visuell vitrine vlies voellig vogel vokabel vokal
volant voll vollauf vollmond vorab voran voraus vorbei vorder vorerst vorfahr vorhaben vorhang vorher vorhin vorlaut
vorlesen vormals vorn vornehm vorrat vorsorge vortrag vorweg vulkan waage wabe wach wache wachen wachs wachsam wachsen
wachstum wachtel wackeln wacklig waechter waehlen waerme waermen waesche waessern waffel wagemut wagen wahl wahr
wahren wahrhaft wal wald waldhorn waldig waldkauz waldlauf waldmaus waldpfad waldrand waldsee waldweg walfisch walken
wallen walnuss walross walten walze walzen walzer wams wandbild wandel wandeln wandern wanduhr wange wanne wappen ware
warft warte warten warum waschen wasser waten watte watvogel weben weberei wechsel wechseln wecken wecker wedel wedeln
weg wegerich wegrand weich weichen weide weiden weiher weiler weinrot weise weisheit weit weitaus weite weiten weizen
welken welle wellig welpe welt weltweit wende wendel wenden wendig wenig werben werden werfen werft werk werkeln
werken werkzeug wert werten wertvoll wesen wespe weste westen westlich wetten wetter wettern wetzen wichtel wichtig
wicke wickel wickeln widder widmen wiege wiegen wiehern wiese wiesel wildnis wille willig wimmeln wimpel wimper windel
winden windhund windig windrad windrose winkel winken winzer winzig wipfel wippe wippen wirbel wirbeln wirken wirklich
wirksam wirsing wirt wischen wischer wisent wispern wissen wittern witz witzbold witzeln witzig woche woelben wohl
wohlauf wohlig wohltun wohnen wohnlich wolke wolkig wolle wollig wonne wonnig wort wortkarg wortlaut wortlos wortwahl
wucht wuchtig wuerdig wuerfel wuerfeln wuerze wuerzen wuerzig wueste wulst wunder wundern wunsch wurf wurst wurzel
wuseln zacken zackig zaeh zaehlen zaehler zaghaft zahl zahlen zahm zahn zander zange zapfen zappeln zart zartrosa
zauber zauberer zaubern zaudern zaun zeder zeh zehn zehnmal zehntel zeichen zeichnen zeichner zeigen zeiger zeile
zeisig zeit zeitig zeitlos zeitnah zelle zelt zelten zement zenit zentner zentral zentrum zettel zeug zeugnis zickzack
ziege ziegel ziehen ziel zielen ziemlich zier zierde zieren ziffer zikade zimmer zimmern zimt zink zinken zinn
zinnober zipfel zirkel zirkus zirpen zischen zitat zither zitrone zittern zobel zollfrei zoologe zopf zubehoer zuber
zubrot zucker zuckern zudecken zuegig zuenden zuenftig zuerst zufahrt zufall zugabe zugang zugfahrt zugleich zugriff
zugvogel zuhause zuhoeren zuhoerer zukunft zulage zuletzt zuliebe zumal zunft zunge zupfen zurueck zusage zusammen
zusatz zuspruch zustand zutat zutritt zuvor zuwachs zwanzig zweck zwei zweifach zweig zweimal zwerg zwicken zwieback
zwiebel zwilling zwinkern zwirn zwoelf zylinder zypresse
`.trim().split(/\s+/u);
