// The passphrase bleib suggests when you create your bleib, as Safari suggests a strong password: password managers
// can't fill an extension's own page (founder, loop 5). Five common words with hyphens, picked with the browser's
// cryptographic random numbers, never fewer than 20 characters. The word lists are bleib's own (common, short, plain
// ASCII words, so any keyboard can type them): 617 English and 499 German words, about 46 and 45 bits for five.
const english = (
  'able acid acorn actor adult agent album alley amber angle ankle apple apron arch arena armor arrow atlas attic ' +
  'audio autumn award bacon badge bagel baker bamboo banana banjo barn basil basket beach beacon beard beaver ' +
  'bench berry bicycle birch biscuit blanket blossom blue board bonus book border bottle boulder bowl brave bread ' +
  'breeze brick bridge bright brook broom brush bubble bucket buffalo bundle butter button cabin cable cactus ' +
  'cake camel camera candle candy canoe canvas canyon carbon cargo carpet carrot castle cedar cello cereal chair ' +
  'chalk channel cheese cherry chess chimney cider cinema circle citrus city clay cliff clock cloud clover coast ' +
  'cobalt cocoa coconut coffee comet compass copper coral corner cotton cousin cradle crane crater cream creek ' +
  'cricket crown crystal cupboard curtain cushion dahlia daisy dance dawn delta denim desert diamond dinner ' +
  'dolphin donkey door dragon drawer dream drum eagle earth easel echo elbow ember engine falcon fancy feather ' +
  'fence fern ferry fiddle field fig finch fire flag flame flute focus forest fossil fountain fox frame frost ' +
  'fruit galaxy garden garlic gate gecko gentle ginger glacier glass globe glove gold goose grain granite grape ' +
  'gravel green guitar gull hammer harbor harp hazel heart hedge helmet herb heron hill hollow honey horizon ' +
  'horse hotel island ivory jacket jade jelly jewel journal jungle kayak kettle kitten kiwi koala ladder lagoon ' +
  'lake lamp lantern laptop lava lawn leaf lemon lentil letter lily lime linen lion lizard lobster locket lotus ' +
  'lunar lunch magnet mango maple marble market meadow melody melon mesa metal meteor mint mirror mitten monkey ' +
  'moon mosaic moss motor mountain muffin museum music napkin nectar needle nest nickel noodle north nutmeg oak ' +
  'oasis ocean olive onion opal orange orbit orchid otter oval owl oyster paddle palm panda paper parade parrot ' +
  'pasta peach peanut pearl pebble pencil pepper piano picnic pillow pine planet plum pocket poem polar pond ' +
  'poppy potato prism pumpkin puzzle quartz quiet quill rabbit radio rain raisin ranch raven reef ribbon river ' +
  'robin rocket roof rose ruby saddle saffron sail salad salmon sand saturn scarf school scooter season shadow ' +
  'shell shore silk silver sketch sky sled slope snow sofa solar sonnet spark sparrow spice spider spoon spring ' +
  'spruce square squash stable star statue stone storm stream summer sun sunset swan sweater table tango teapot ' +
  'temple tennis thistle thunder tiger timber toast tomato topaz torch tower tractor trail tree trumpet tulip ' +
  'tunnel turtle twig umbrella valley vanilla velvet violet violin volcano wagon walnut walrus water wave whale ' +
  'wheat whistle willow window winter wizard wolf wonder yacht yellow yogurt zebra zero acre alpine anchor antler ' +
  'apricot aqua aspen awning badger ballet barley basin bay beetle bell bison blizzard bloom bobcat bonnet ' +
  'bramble branch brass bronze bud bugle bunny burrow cabbage cameo canal candor caramel cardinal cashew cavern ' +
  'celery chapel cheetah chestnut chorus cinder clam cliffside cobble comb cookie coyote crab crimson crocus ' +
  'crumb cumin cypress dew dune elm emerald falls fennel fiesta firefly fjord flannel flint forge frog gazelle ' +
  'geyser gingko glade glow goblet gondola gorilla grove guava hamlet harvest hawk heather hibiscus hippo holly ' +
  'hummus iceberg igloo indigo iris jasmine juniper kale kelp kernel lark lavender ledge lemur lilac llama loft ' +
  'lynx mammoth mantle marsh meerkat merit midnight mimosa minnow moose mulberry mural mustard narwhal nebula ' +
  'nomad nougat oatmeal ocelot okra onyx orchard osprey paprika parsley pastel pecan pelican penguin peony pewter ' +
  'pigeon pilot pinecone pistachio plaza plume prairie pretzel puffin quail quiche quinoa radish rapids raspberry ' +
  'redwood rhubarb ridge ripple rooster rosemary rowboat rye sage sapphire sardine satin scallop sequoia sesame ' +
  'shamrock sherbet shrimp sierra slate sorbet spinach squirrel stork summit sundial swallow sycamore tadpole ' +
  'tamarind tapestry teal thyme toucan trellis truffle tundra turnip tweed vapor verbena vista waffle warbler ' +
  'wasabi wharf wren yarn zinnia ' +
  '').trim().split(' ');
const german = (
  'abend ahorn ampel anker apfel april atlas auge bach backe bad bahn balkon ball banane bank bart baum beere ' +
  'berg besen biene birke birne blatt blau blitz blume boden bogen bohne boot brot brief brille bruder brunnen ' +
  'buch bucht burg butter dach dampf decke delfin dorf drache draht dusche ecke efeu eiche eimer eis elch engel ' +
  'ente erbse erde esche esel eule fabel faden fahne falke farbe farn feder feld fels fenster ferne fest feuer ' +
  'fichte figur film fisch flamme flasche flocke floh flur flut fohlen forelle frosch frucht funke gabel garten ' +
  'gast geige gelb gemse gipfel glas glocke gold gras gruen gurke hafen hafer hagel hahn hammer harfe hase hecht ' +
  'hecke heft held hemd herbst herz heu himmel hirsch hof honig horn hose huhn hummel hut igel insel jacke jagd ' +
  'juni juli kaffee kahn kakao kamel kamm kanal kanne karte kater katze kegel kekse kerze kessel kiefer kino ' +
  'kirche kirsche kissen kiste klee knopf koch koffer kohl komet kompass korb korn krabbe kranich kreide kreis ' +
  'krone kuchen kugel kunst kupfer kurve lachs lampe land laterne laub leder leiter lerche licht linde linse ' +
  'loewe luchs luft mais mandel mantel marder markt maus meer mehl meise melone milch minze mond moos morgen ' +
  'motte moewe muschel musik mutter nacht nadel nebel nelke nest netz nudel nuss oase ofen ohr oliven onkel oper ' +
  'orgel otter paket palme papier pappel park pfanne pfeffer pferd pflaume pilz pinsel platz polar post pudel ' +
  'puppe quelle rabe rad rahmen rasen raupe regen reh reis rinde ring rock rose rubin ruder saal sack saft salat ' +
  'salz samen sand sattel schaf schal schiff schild schnee schuh see segel seide seil senf sessel sichel silber ' +
  'sofa sommer sonne spatz spiegel spinne stadt stahl stein stern stiefel storch strand strauch strom stuhl sturm ' +
  'suppe tal tanne tante tasche tasse tau teich teller tiger tinte tisch topf traum treppe tulpe turm ufer uhr ' +
  'ulme vase vogel wagen wald wal wand wasser watte weide wein weizen welle wiese wind winter woche wolke wolle ' +
  'wurzel zange zebra zelt ziege zimmer zitrone zucker zug zweig abenteuer acker affe ast bambus bauer becher ' +
  'biber brezel bremse buche dattel daumen degen deich distel dohle donner duene dunst echse eisen elster ernte ' +
  'espe falter fasan feige filz fink flieder floss fluss forst fuchs gans gecko gerste giebel ginster gitarre ' +
  'glut granit grille groschen gurt hain halm hanf harz hasel hering hobel hummer huegel imker ingwer jaguar ' +
  'joghurt juwel kaktus kapelle karpfen kastanie kauz kiesel kiwi klippe knospe kobold kokos koralle kraut kresse ' +
  'kuckuck kuerbis lagune lava lavendel leuchte lilie linsen loeffel lotus magnet mammut marmor matrose meteor ' +
  'mispel mohn muehle muskat narzisse nashorn nougat ocker orange orchidee palast panda papagei paprika pelikan ' +
  'perle pfau pinguin pirat pistazie planet pokal prisma quarz rabatt rakete regal rettich riese robbe rosine ' +
  'safran salbei sardine schatz schwan seerose sekt sellerie sirup skizze sonett spargel specht stoff strudel ' +
  'tabak taucher thymian tomate topas truhe tukan tundra uhu vanille veilchen vulkan wachtel walnuss wanne wespe ' +
  'wiesel wimpel wolf zander zeder zimt zirkus zwiebel ' +
  '').trim().split(' ');

export const passphraseWords = { en: english, de: german } as const;

// A uniform index below `size`, without the bias a plain modulo would add.
function pick(size: number, random: (values: Uint32Array) => Uint32Array) {
  const limit = Math.floor(0x1_0000_0000 / size) * size;
  const value = new Uint32Array(1);
  do random(value); while (value[0]! >= limit);
  return value[0]! % size;
}

export function suggestPassphrase(language: 'en' | 'de' = 'en', words = 5,
  random: (values: Uint32Array) => Uint32Array = values => crypto.getRandomValues(values)) {
  const list = passphraseWords[language];
  for (;;) {
    const phrase = Array.from({ length: words }, () => list[pick(list.length, random)]!).join('-');
    if (phrase.length >= 20) return phrase;
  }
}

// Copies the suggested passphrase and, where the browser lets bleib read the clipboard, clears it after 90 seconds if it
// still holds that passphrase (never something the person copied since).
export async function copyForAWhile(text: string, clipboard: Pick<Clipboard, 'writeText' | 'readText'> = navigator.clipboard,
  wait = 90_000, later: (run: () => void, ms: number) => unknown = (run, ms) => setTimeout(run, ms)) {
  await clipboard.writeText(text);
  later(() => {
    void clipboard.readText().then(current => current === text ? clipboard.writeText('') : undefined).catch(() => {});
  }, wait);
}
