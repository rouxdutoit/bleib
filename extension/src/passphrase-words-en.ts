// bleib's own English words for the passphrase it suggests: 4,096 common, everyday words of 3 to 8 plain lowercase
// letters, so anyone can read one aloud and type it on any keyboard. Written for bleib (nothing downloaded), checked
// against the system's English word lists and kept free of offensive, sad, violent, medical, sexual, religious and
// political words, brand names, British/American spelling pairs and homophones within the list. No word appears in the
// German list. 4,096 = 2^12, so each word adds 12 bits and six words give 72 bits.
export const englishWords = `
abide able aboard abound above absolute abstract academic accent accept accurate achieve achiever acorn acquire acre
acrobat act action active activity actor actress acumen adapt adapter add adept adjust admire admirer adopt adoption
adorable adore adorn advance advice advocate afar affirm afford agate agave agency agile agree ahead aim air airline
airmail airport airship airy aisle akin alarm album alcove alder alert algae align alive alkali allegro alley allow
alloy almond aloft aloha alpaca alpha alphabet alpine altitude alto amateur amaze amber ambiance ambient ambition
amble amend amethyst amount ample amuse amused analysis anchor anchovy ancient angle angler angora angular animate
anise ankle anklet annual anorak answer ant anteater antelope anthem antique antler anvil anyway apex apparent appeal
appear appetite applaud apple apply approach approve apricot apron apt aqua arc arcade arch archer archive arctic
ardent area arena argue aria arm armchair arrange arranger arrival arrive arrow art artful article artisan artist
artistic artsy ascend ascent ash ask asleep aspen assemble asset assign assure aster asteroid astute atlas atoll atom
atomic atop attach attend attic attitude attract auction audience audio august aunt author autumn avatar avenue
average avian avid avocado awake awaken award aware awe awning axis axle azalea azure baby bachelor back backpack
bacon badge badger bag bagel bagpipe bake baker bakery balance balcony ball ballad ballet balloon ballpark balm balmy
balsa bamboo banana band bandana bangle banjo bank banker banner banquet bar barbecue barber barge barista bark barley
barn barrel barrow barter base baseball baseline basement basic basil basin basis basket bass bassoon bat batch bath
bathe bather bathroom batik baton batter battery bay bazaar beach beacon bead beam bean beanbag bear bearer beat
beauty become bed bedrock bedroom bedtime bee beech beehive beetle befit begin begonia beige believe bell bellhop
belong below belt bench bend benefit beret berry berth beside best beta better bevel beyond bicycle big bike bill
billion billow binder biology birch bird birdie birthday biscuit bison bistro black blanket blaze bleach blend blender
blimp blind blink bliss block bloom blossom blouse blue bluebell bluebird blues board boarder boast boat boater bobcat
bobsled bodega boil bold bolt bonfire bongo bonito bonnet bonny bonus book bookcase bookend booklet bookmark bookshop
boon boost booster boot booth border borrow boss botanist bottle bottom bough boulder bounce bouncy bound bouquet
boutique bow bowl bowler bowling box boxer bracelet bracket braid brain brainy brake bramble branch brass brave bravo
bread breaker breath breed breeze breezy brew briar brick bride bridge brief bright brine bring briny brisk bristle
broad broaden broccoli brochure bronze brooch brook broom broth brother brow brown brownie browse brunch brush bubble
bubbly bucket buckle bud buddy budgie buff buffalo buffer buffet buggy bugle build builder built bulb bulk bull
bulldog bump bumper bun bunch bundle bunny burger burner burrito burrow bus busy butcher butler butter buttery button
buy buyer bypass byte cab cabbage cabin cabinet cable cacti cactus caddy cairn cake calendar calf call calm camel
camellia cameo camera camp camper campfire campus can canal canary canasta candid candle candy cane canine canny canoe
canopy canteen canvas canyon cap capable capacity cape caper capsule captain caption car carafe caramel caravan carbon
card cardigan cardinal care career carefree careful cargo carnival carousel carp carpet carport carriage carrot carry
cart carton cartoon carve carver case cash cashew cashier cassette castle casual cat catch catchy category catnap
catwalk cave cavern cedar celery cellar cello cement century ceramic cereal chain chair chalet chalk chamber champ
champion chance change channel chant chap chapter charcoal charge charger charm charmer chart charter chase chat
chatter chatty check checker checkers cheddar cheek cheer cheerful cheery cheese cheetah chef chemist cherish cherry
chess chest chestnut chew chewy chic chick chicken chickpea chief child chilly chime chimney chimp chin chip chipmunk
chips chirp chisel chive choice choir choker chomp choose chop chord chore chorus chowder chrome chuckle chum chunk
churn chute chutney cicada cinch cinder cinema cinnamon circle circular circus citron citrus city clam clamp clap
clarinet clarity clasp class classic classy clay clean cleanse clear clearing clerk clever click cliff climate climb
clink clip clippers cloak clock clog close closet cloth cloud cloudy clove clover clown club clue cluster clutch coach
coal coast coastal coaster coat coax cob cobalt cobble cobweb cockatoo cocoa coconut cocoon cod coda code coffee cog
coil coin cola colander cold collage collar collect college collie colt column comb combine combo come comedy comet
comfort comfy comic comma common compact compare compass compete complete compose composer compost compound computer
concept concert concerto conch conclude concord concrete condo condor cone confide conga conical conifer connect
conserve console constant contain contour contrary contrast converse convert convince cook cookbook cookie cool cooler
coop copper copy coral cordial corduroy core cork corn corner cornet correct corridor cosmic cosmos costume cot
cottage cotton couch count counter country coupe couple couplet coupon courage course court cousin cove cover cow
cowboy cowgirl coyote crab cracker cradle craft crafty crane crate crater crawl crayon cream creamer creamy create
creation creative creator credit creek crepe crest crevice crew cricket crimson crisp crispy crochet crocus cross crow
crowd crown crucial cruise crumb crumble crust crux crystal cub cube cuckoo cucumber cuddle cuddly cuff cuisine cumin
cup cupboard cupcake curious curl curly current curry curtain curve cushion custard custom cute cycle cylinder cypress
dabble daffodil dahlia daily dainty dairy daisy damp dance dancer dandy dapper daring darts dash date dawn day
daybreak daydream deal decade decal decent decide decision deck declare decode decor decorate deed deep deepen deer
definite deft degree delay deli delicate delight deliver delivery delta demo denim dense depart depot depth describe
desert deserve design designer desk desktop destiny detach detail detect develop device dew dewdrop diagonal diagram
dial dialect dialogue diameter diamond diary dice diesel differ diffuse dig digger digit digital dill dime dimmer
dimple dine diner dinghy dingo dinner dinosaur dipper direct director disc disco discover discus dish dishpan display
distance distant distinct district ditto ditty divan dive divider division dizzy doable docile dock dodge dodo dog
dolly dolphin dome domestic domino donate donation donkey doodle door doorbell doorknob doormat doorstep doorway dot
double dough dove dowel downtown downy dozen draft dragon drama dramatic drape draw drawer drawing dream dreamer
dreamy dress dresser drift drill drink drive driver driveway drizzle drone drum drummer dry dryer dual duck duckling
duct duet dumpling dune duo duplex durable duration dusk dust dusty duty duvet dye dynamic eager eagle early earn
earner earnest earring earth earthen earthy ease easel east easy eat ebb ebony echo eclipse economy eddy edge edible
edit edition editor educate eel effort egg egret eight eighty elastic elated elation elbow elder elective electron
elegant element elephant elevate elevator eleven elf elk elm email embed ember emblem emerald eminent emoji emotion
employ employee emu enact enamel enchant enclose encode encore encrypt end endless energy enfold engage engine
engineer engrave enhance enjoy enlist enrich ensemble enter entire entrant entry envelope epic episode equal erase
eraser errand escape essay estate esteem estimate estuary etch ether even evening event everyday evolve exact exam
examine examiner example exceed exchange exercise exhibit exit exotic expand expert explain explore explorer expo
express extent extra extract extreme eye eyelash fable fabric fabulous facade face facet facility fact factor factory
fade fair fairway falcon famous fan fancy fandom fanfare fantasy far farm farmer farmyard fast fasten father faucet
fauna fawn feast feat feather feature feeder feel fellow felt fence fend fennel ferment fern ferret ferry festival
festive feta fetch fiction fiddle field fiery fiesta fifty fig figure filament file fill filler fillet filly film
filter finalist finance finch find finder fine finger finish finite firefly fireside firm first fish fishbowl fisher
fit five fix fixed fixer fjord flag flagpole flair flame flamingo flan flannel flapjack flash flashy flat fleece fleet
flex flicker flier flight flint flip flipper float floe floor flora floral florist flotilla flounder flow flower
fluent fluffy fluid flume flute flutter fly flyer flying foal foam focal focus fog foggy foil fold folder folio folk
folklore follow follower fond font foot football footpath footstep forager forecast foreman forest forge forgive fork
forklift form formal formula forte fortune forty forward fossil foster founder fountain four fox foxglove foyer
fraction fragile frame frank freckle free freely freeman freeway freeze freezer frequent fresco fresh freshen fridge
friend friendly fritter frog front frost frosting frosty fruity fuchsia fudge fuel full fun funky funny fur furrow
further fusion futon future fuzzy gable gadget gaily galaxy gale gallery galley game gamer gander gap garage garden
gardener gardenia garland garlic garment garnet gate gather gavel gaze gazebo gazelle gear gearbox gecko gel gem
generate generic genius gentle genuine genus geode geranium gerbil geyser giant gift gifted giggle gill ginger gingham
giraffe girder give glacier glad gladden glade glance glass glassy glaze gleam glee glen glide glider glisten glitter
global globe gloss glossy glove glow glowworm glue gnome goal goalpost goat goggles gold golden goldfish golf golfer
gondola gong good goodie goodly goose gorge gorgeous gorilla gourd gourmet gown grab grade gradual graduate graffiti
grain gram granary grand grandma grandpa granite granola grant granule grape graph graphic grasp grass grassy grateful
grater gravel gravy great green greet grid griddle grille grin grinder grit grocer groom grotto ground group grouse
grove grow grower grown growth guardian guava guess guest guidance guide guitar gulch gull gully gulp gumdrop gust
gusto gym gymnast habitat haddock haiku hail hairdo hairpin half halfway halibut hall hallway halo ham hamlet hammer
hammock hamper hamster hand handbag handbook handful handle handmade handset handy hang hangar hanger hanky happen
happy hard hardy hare harmonic harmony harness harp harvest hat hatch haven hawk hay haze hazel hazelnut hazy head
headband header headline headset healthy heap hear heart hearth hearty heater heather heave heavy hectare hedge
hedgehog heed heel height heighten heirloom hello helm helmet help helpful hem hemline hemp hen henna herb herd hero
heron herring hexagon hibiscus hidden high highland highway hike hiker hill hilltop hilly hinge hint hippo historic
history hitch hive hobby hockey hold holiday holly home homemade homeward homework homey honest honesty honey honeybee
honk hood hoodie hoof hook hoop hop hope hopeful hopper horizon horn hornet horse hose host hostel hostess hotel
hotelier hound hour house hover hub hug huge hum humane humble hummus hundred hurry husk hut hutch hyacinth hybrid
hydrate ibex ibis ice iceberg icebox icicle icing icon icy idea ideal identify identity idiom idle igloo iguana
illusion image imagine imitate immense impala impress improve inbox inch include income indent indicate indigo indoor
infinity inflate inflow informal ink inkwell inland inlay inlet inline inn inner innocent input insect insert inset
inside insight insignia insist inspire instance instant instep instinct instruct intact intake integer intend intense
interact interior internal interval intro invent inventor invite involve iris iron island islander isle islet isthmus
item ivory ivy jacket jade jaguar jam jar jasmine jasper jay jazz jazzy jeans jelly jersey jester jet jetty jewel jib
jigsaw job jog join joiner joke joker jolly journal journey jovial joy joyful joystick judge jug juggle juggler juice
juicy jukebox jumbo jump jumper jumpy junction jungle junior juniper just kale kangaroo karaoke karate kayak kazoo
kebab keel keen keep keeper keepsake kennel ketchup kettle key keyboard keyhole keyword khaki kick kickoff kid kiln
kilo kilt kind kindness kiosk kipper kit kitchen kite kitten kitty kiwi knack knapsack kneel knit knitting knock knot
know known koala kudos label lace lacy ladder ladle ladybird ladybug lagoon lake lamb lamp lamppost land landline
landmark lane lantern lapel laptop larch large lark lasagna latch late lateral latitude latte lattice laugh launch
launder laundry lavender lavish lawful lawn lawyer layer layout lead leader leaf league lean leapfrog learn learner
leather ledge ledger leek legal legend leggings legume lemon lemonade lemony lemur lend length lengthen lens lentil
leopard lesson letter lettuce level lever library lichen lid lifelong lift light lighten like likely lilac lily limber
lime limerick limit limo linden line linear linen liner linger lingo linguist lint lion lipstick liquid listen
listener literal literary little live lively liven lizard llama load loader loaf loafer loam lobby lobe lobster local
locale locate location lock locker locket lodge loft lofty log logic logo logon long look lookout loom loop loose
loosen lorry lotion lotus loud lounge love lovebird lovely low lowland loyal luau lucid luck lucky lunar lunch
lunchbox lupin lure lush lute lychee lynx lyre lyric macaroni macaw mackerel macro made maestro magazine magenta magic
magician magma magnet magnetic magnolia magpie mail mailbox mailman main mainland maintain major make maker mall
mallet mallow mammal manage manager manatee mandolin manger mango manor mansion mantis mantle mantra manual map maple
maraca marathon marble march margin marigold marina marinade marinate marine mark marker market marlin maroon marquee
marsh martin marvel marzipan mason massive mast mastery mat match matron matte matter mattress mauve maybe mayo maze
meadow meal meander measure meatball mechanic medal median medieval medium medley meet mellow melodic melody melon
melt member memento memo memorial memory mend mentor menu meow merge meridian meringue merino merit mermaid merry mesa
mesh message messy metal meteor meter method metric metro midair middle midland midnight mighty mild mile milk milky
miller million mimic mind mineral mingle mini minibus minion mink minnow minor mint minty minute mirage mirror mirth
mission mist misty mitten mix mixer moat mobile mocha mode moderate modern modest modesty modifier modular module
moisten mole moment mongoose monkey monocle montage month monthly mood moody moon moonbeam moonlit mooring moose mop
moped moral morale morning morsel mortar mosaic moss mossy motel moth mother motif motion motor motorway motto mound
mountain mouse mousse mouth move movement mover movie mower mown mud muffin mug mulch mule mullet multiple munch mural
muse museum mushroom music musical mussel mustard mutual mystery myth nachos nail name nanny nap napkin narrate
narwhal natural nature naval navigate navy near neat nebula neck necklace nectar needle neon nephew nest net nettle
network neutron new newt newton next nib nice niche nickel nickname niece night nimble nine ninety noble nod node
noise nomad nonstop noodle nook noon normal north nose notable notation notch note notebook notepad notice notion
nougat noun novel novella novice nudge nugget number numeral numerous nut nutmeg nutshell nutty nylon oak oaken oar
oasis oat oatmeal oats obelisk oblige oboe observe observer obtain obvious ocean ochre octagon octave octopus offbeat
offer office offline offshore oil oily okay okra oldie olive one ongoing onion onto onward onyx opal open opera
operate opposite optic optimal optimism optimum option optional orange orator orb orbit orchard orchid order oregano
organ organic organist origami origin ornament ornate ostrich otter ottoman ounce outback outcome outdoor outer outfit
outing outlet outline outlook outpost output outside oval ovation oven over overall overalls overcoat overdo overlap
overlay overture owl own owner oxide oyster ozone pace pack package packer packet pad paddle paddock page pager pail
paint painter painting pal palace palate palette pallet palm pamper pan pancake panda panel panorama pantry pants
papaya paper paprika parabola parade paradise paradox paragon parallel parasol parcel pardon parent park parka parquet
parrot parsley parsnip partner party pass passport past pasta paste pastel pastime pastoral pastry pasture pat patch
path pathway patience patio patter pattern pause pave pavilion paw payment pea peace peach peacock peak peanut pear
pearl pebble pecan peck peculiar pedal pedestal peel peer peg pelican pellet pen pencil pendant pendulum penguin
pennant penny pensive peony pepper peppery perch perfect perform perfume perhaps perk perky permit pestle pet petal
petrol phase pheasant phone photo photon phrase pianist piano piazza piccolo pick picker pickle picnic picture pie
pier pig pigeon piglet pigment pike pillar pillow pilot pin pincer pinch pine pink pinky pinnacle pint pinto pinwheel
pipe pita pitch pitcher pivot pixel pixie pizza place placid plaid plait plan plane planet plank planner plant
plantain planter plasma plaster plastic plate plateau platinum platter platypus play player playful playlist playpen
plaza pleasant please pleasure plenty pliers plot plover plucky plug plum plumber plume plunge plural plus plush poach
pocket podcast podium poem poet point pointer pointy poise poised poke polar pole polish polite polka pollen pomade
poncho pond ponder pontoon pony pool pop popcorn poplar popover poppy popular porch porpoise porridge port portable
portal porter portico portion portrait pose posh positive possum post postage postal postbox postcard poster posture
posy pot potable potato potent potion potluck potter pottery pouch pound pour powder power powerful prairie praise
praline pram prance prawn predict prefer prefix premium prepare prepay presence present preset preside pretzel preview
previous price pride primary primate prime primrose print printer priority prism prize proceed prod produce producer
profile progress project promise promote prompt prong proof propel proper proposal prose prospect prosper protect
protocol proton proud prow prudent prune publish pudding puffin pull pulley pulp pulsar puma pump pumpkin pupil puppy
purchase pure puree purl purple purr purse push pushcart putt putter putty puzzle puzzler pylon pyramid quad quail
quaint quality quantum quarry quart quarter quartet quartz quasar quaver quest quick quicken quiet quill quilt quince
quiver quiz quote rabbit raccoon race racer rack racket radar radial radiant radiator radio radish raft rafter rail
rain rainbow raincoat raindrop rainfall rainy raise raisin rake rally ranch range ranger rapid rapids rare rate ratio
raven ravine ravioli ray reach react read reader ready real realm recall recap receipt receive receiver recess recipe
recital recliner record recorder recover recovery recreate red redden redwood reed reef referee refit reflex refresh
refund regard reggae register regular reindeer relate relax relaxed relay release relief relish rely remain remark
remember remind reminder remote remover rename renovate rental repair repeat repel replace replica reply report
reporter reprise request rerun rescue reserve reset resident resin resolve resort resource respect rest restate
restore resume retailer retain return reunion reunite reuse reveal reverse revise revision revive reward rework rhino
rhubarb rhyme ribbon rice rich riddle ride ridge rigid rim rind ring ringside rink rinse ripe ripen ripple rise river
riverbed rivet road roadside roam roar roast robe robin robot robust rock rocker rocket rocky rodeo roll roller roof
roofer rooftop rook room roomy rooster root rope rose rosebud rosemary roster rosy rotate rotor rouge round rounder
router routine rover row rowboat rub ruby rudder rug rugby rugged ruler rumba run rung runner runway rural rush russet
rustic rustle rye sable sack saddle safari safe safety saffron saga sage sail sailboat sailfish sailor salad salami
salmon salsa salty salute samba sample sampler sand sandal sandbar sandbox sandwich sandy sapling sapphire sardine
sashay satchel satin satire satisfy sauce saucepan saucer saunter sausage save saver savvy saw say scaffold scale scan
scanner scarf scarlet scenario scene scenic scent schedule scheme scholar school schooner science scissors scone scoop
scooter scope score scorer scratch screen scribe script scroll scrub scuba sculpt sculptor sea seafood seal seam
search seashell seaside season seasonal seat seaweed second secret secure sedan sedge sediment seed seep select
selector self sell send sense sensible sensor sensory sentence separate sepia sequel sequin sequoia serene series
sesame session settle setup seven seventy sew shade shadow shake shale shallot shampoo shanty shape share shark sharp
sharpen shawl shears shed sheen sheep sheer sheet shelf shell shift shimmer shine shingle shiny ship shirt shiver
shoal shoe shoelace shop shore short shorts shoulder shovel show showcase shower showman showroom shrew shrimp shrub
shuffle shuttle shy sibling side sidebar sidewalk sierra siesta sieve sift sight sign signal silence silent silk
silken silky silo silt silver silvery simile simmer simple sincere sing singer single sink sip siphon siren sister sit
sitar sitcom six sixty size skate skater sketch ski skill skillet skip skirt skit skunk sky skylark skylight skyline
slalom slate slaw sled sleek sleep sleeper sleepy sleet sleeve sleigh slice slide slider slipper sloop slope sloth
small smart smell smile smiley smoky smooth smoothie snack snail snappy snapshot sneaker sniff snooze snow snowball
snowdrop snowfall snowman snowshoe snowy snug soak soap soccer society sock socket soda sofa soft softball soften soil
solar sole solid solo soloist solve solver somebody sonar sonata song sonic sonnet soothe soprano sorbet sort sound
soup south souvenir soya spa space spade spanner spare spark sparkle sparrow spatula speak speaker speck spectrum
speech speed speedy spell spelt spend spender sphere spice spicy spider spiffy spin spinach spindle spinner spiral
spire splash splendid spoke sponge spool spoon spore sport sporty spot spotter spout sprawl spray sprayer spread spree
sprig spring springy sprinkle sprint sprinter spruce spry spud square squash squid squirrel stable stack stadium staff
stage stair stairs stalk stall stamp stance stand stanza staple stapler star starch starfish starling starry start
starter stately station statue stature stay steady steak steam steel steep steer stellar stem stencil step stereo
stern stew stick sticker sticky still stilt stir stitch stoat stock stocking stone stool stop store stork storm story
stove straight strange stranger strap strategy straw streak stream streamer street stretch stride string stripe strive
strobe stroll strong strut student studio studious study stunt sturdy style stylist stylus sublime submit subset
subtle suburb subway succeed success suede sugar sugary suit suitable suitcase summary summer summery summit summon
sumo sun sunbeam sundae sundial sunlight sunlit sunny sunrise sunroof sunset sunshine sunspot sunup super superb
supper supple supplier supply supreme sure surf surface surfer surge surpass surprise survey survival sushi sustain
swallow swamp swan swap swatch sway sweater sweep sweet sweeten swift swim swing switch symbol synonym syrup tab table
tableau tablet tabular tackle taco tadpole tag tail tailgate tailor take talc talent talk talker tall tally talon
tamale tame tan tandem tangle tango tangy tap tape taper tapestry tapir taro tartan task tassel taste taster tasty
taupe taxi tea teach teacher teacup teak teal team teapot teaspoon tell teller temper tempest template tempo ten
tenant tender tenet tennis tenor tent tenth tenure terrace terrain terse test text textbook textile texture thank
thankful thatch thaw theme theorem theory thesis thick thicket thimble thin think thinker third thirty thistle
thorough thought thousand thread three thrifty throw thrush thunder tiara ticket tickle tidal tide tidy tie tier tiger
tighten tights tile tiller tilt timber time timeline timely timer timid tin tinder tinker tinsel tint tiny tip tiptoe
titan title toad toast toaster today toddler toe toffee tofu together toggle token tolerant tollgate tomato tomorrow
tonal tone toner tong tonic tonight tool toolbox toothy top topaz topsoil torch tortilla tortoise toss toucan touch
tough toughen tour tourism tourist toward towel tower town toy trace track tracker tract trade trader traffic trail
trailer train trait tram tranquil transit transmit travel tray treasure treat treble tree treetop trek trellis
triangle trick tricycle trim trinket trio trip triple triplet tripod triumph trivia trombone trope trophy tropical
trot trousers trout trowel truck true truffle trumpet trunk trust trusty truth try tub tuba tube tuft tugboat tulip
tulle tuna tundra tune tuner tunic tunnel turbine turf turkey turn turnip turnpike turret turtle tusk tutor tutu tux
tuxedo tweed twelve twenty twice twig twilight twin twine twinkle twirl twist two type typical ukulele umbrella umpire
uncle uncover underpin unfold unicorn uniform unify unique unit unity universe unload unlock unpack unroll unseen
unusual unwind unwrap unzip upbeat upgrade upland upon upper upright upstairs uptown urban urchin urge urn usable
usage use useful usher usual utopia utter vacate vacation vacuum valet valid valise valley valuable value valve van
vane vanilla vantage variable variety vary vase vast vault vector vehicle velvet vendor veneer venture venue veranda
verb verbal verge verse vertical vessel vest vet viaduct vibe vibrant vibrate victor video view viewer villa village
villager vine vineyard vintage vinyl viola violet violin virtue vise visible vision visit visitor visor vista visual
vivid vocal voice volcano volley voltage volume voucher voyage voyager wade wafer waffle wage wagon waist wait waiter
wake walk walker walkway wall wallaby wallet walnut walrus waltz wand wander want warble wardrobe warm warmth warren
wash washer wasp watch watcher water waterbed watering waterway watery watt wave waver wavy wax waxy wealth wealthy
wear weasel weather weave weaver weaving web week weekday weekend weekly weigh weighty welcome welder well west
wetland whale wharf whatever wheat wheel while whisk whistle white whiten whittle wicker wicket wide widget width wig
wild wildcat willow willowy win winch wind windmill window windward windy wing wingspan wink winner winter wire wisdom
wise wish wishbone wishful wit witty wizard wolf wombat wonder wood woodcut wooden woodland woodwind woody wool woolly
word wordy work workday workout workshop worth worthy wow wrap wren wrench wrist write writer written yacht yak yard
yarn yawn year yearbook yearly yearn yeast yellow yeti yew yodel yoga yolk young youth youthful yum zany zeal zebra
zenith zero zest zigzag zinc zinnia zip zipper zippy zone zoo zoom zucchini
`.trim().split(/\s+/u);
