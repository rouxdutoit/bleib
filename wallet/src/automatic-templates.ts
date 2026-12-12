import { homeStatement } from './local-memory.js';
import { sensitiveTopic } from './memory-topics.js';
import { cities, placesWithArticle, regions } from './place-names.js';
import type { Slot } from './slots.js';

// Exact membership keeps institutions, streets and unlisted districts out of the automatic rule.
function isLocality(value: string) {
  const [name, region, extra] = value.split(', ');
  return Boolean(name && extra === undefined && (region === undefined || regions.has(region)) &&
    (cities.has(name) || regions.has(name) || placesWithArticle.has(name)) && !sensitiveTopic(value));
}

const home = /^(?:i (?:(?:now |currently )?(?:live|reside) in|live near|commute from)|i(?: am|'m) based in|my home is(?: in)?|ich (?:wohne in der nähe von|lebe in der nähe von|wohne in|lebe in|pendle (?:aus|von))|mein(?:e)? (?:wohnort|zuhause) ist(?: in)?) (.+?)(?: now)?$/iu;
const office = /^(?:i work (?:in|remotely from)|my office is in|ich arbeite (?:in|(?:remote|im homeoffice) (?:in|aus|von))|mein büro ist in) (.+)$/iu;

export function citySlot(statement: string): 'location.home' | 'location.office' | undefined {
  const town = home.exec(homeStatement(statement).replace(/[.!]$/u, ''))?.[1];
  if (town && isLocality(town)) return 'location.home';
  const workTown = office.exec(statement)?.[1];
  if (workTown && isLocality(workTown)) return 'location.office';
}

const count = '(?:two|three|four|five|six|seven|eight|nine|ten|[2-9]|10)';
const anzahl = '(?:zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|[2-9]|10)';
const age = '(?:0|[1-9][0-9]?|1[01][0-9]|120)';
const childrenAges = `(?: aged ${age}(?: and ${age})?)?`;
const kinderAlter = String.raw`(?: \(${age}(?: und ${age})?\))?`;
const childCount = `(?:(?:a|one|1) (?:child|kid|daughter|son)${childrenAges}|a (?:son and a daughter|daughter and a son)|${count} (?:children|kids|daughters|sons)(?:, ${age} and ${age}| \\(${age} and ${age}\\)|${childrenAges}))`;
const kinderAnzahl = `(?:(?:ein kind|einen sohn|eine tochter)${kinderAlter}|${anzahl} (?:kinder|söhne|töchter)(?:, ${age} und ${age}| im alter von ${age} und ${age}|${kinderAlter}))`;
const oneSibling = '(?:a(?: younger| twin)?|an older|one|1) (?:brother|sister|sibling)';
const family: [Slot, RegExp, RegExp][] = [
  ['people.child',
    new RegExp(`^(?:(?:i|we) have ${childCount}|i(?: am|'m) married with ${childCount}|my (?:children|kids|daughters|sons) are ${age} and ${age}|my (?:child|kid|daughter|son) is ${age}(?: years? old)?)$`, 'iu'),
    new RegExp(`^(?:(?:ich habe|wir haben) ${kinderAnzahl}|ich bin verheiratet und habe ${kinderAnzahl}|meine (?:kinder|söhne|töchter) sind ${age} und ${age}|mein(?:e)? (?:kind|sohn|tochter) ist ${age}(?: jahre? alt)?)$`, 'iu')],
  ['people.sibling',
    new RegExp(`^(?:i have (?:(?:${oneSibling}|${count} (?:brothers|sisters|siblings))${childrenAges}|a brother and a sister|a sister and a brother|${count} brothers and a sister|${count} sisters and a brother|no siblings)|i(?: am|'m) an only child|my (?:brother|sister|sibling) is ${age}(?: years? old)?)$`, 'iu'),
    new RegExp(`^(?:ich habe (?:(?:einen (?:(?:älteren|jüngeren) )?bruder|einen zwillingsbruder|eine (?:(?:ältere|jüngere) )?schwester|eine zwillingsschwester|ein geschwister|${anzahl} (?:brüder|schwestern|geschwister))${kinderAlter}|einen bruder und eine schwester|eine schwester und einen bruder|keine geschwister)|ich bin einzelkind|mein(?:e)? (?:bruder|schwester) ist ${age}(?: jahre? alt)?)$`, 'iu')],
  ['people.parent',
    new RegExp(`^(?:i have (?:a (?:mother|father)|two parents)|my (?:mother|father|mum|mom|dad) is ${age}(?: years? old)?)$`, 'iu'),
    new RegExp(`^(?:ich habe (?:eine mutter|einen vater|zwei eltern)|mein(?:e)? (?:mutter|vater|mama|papa) ist ${age}(?: jahre? alt)?)$`, 'iu')],
  // The grammatically masculine German “einen Partner” is the generic form.
  ['people.partner',
    /^(?:i(?: am|'m) married|i have a partner)$/iu,
    /^ich (?:bin verheiratet|habe einen partner)$/iu],
];
const familyPlace: [Slot, RegExp][] = [
  ['people.child', /^(?:my (?:(?:child|kid|daughter|son) lives|(?:children|kids|daughters|sons) live) in|mein(?:e)? (?:(?:kind|sohn|tochter) wohnt|(?:kinder|söhne|töchter) wohnen) in) (.+)$/iu],
  ['people.sibling', /^(?:my (?:(?:brother|sister|sibling) lives|(?:brothers|sisters|siblings) live) in|mein(?:e)? (?:(?:bruder|schwester) wohnt|(?:brüder|schwestern|geschwister) wohnen) in) (.+)$/iu],
  ['people.parent', /^(?:my (?:(?:mother|father|mum|mom|dad) lives|parents live) in|mein(?:e)? (?:(?:mutter|vater|mama|papa) (?:wohnt|lebt)|eltern (?:wohnen|leben)) in) (.+)$/iu],
  ['people.grandparent', /^(?:my grandparents live in|meine großeltern (?:wohnen|leben) in) (.+)$/iu],
  ['people.in_law', /^(?:my in-laws live in|meine schwiegereltern (?:wohnen|leben) in) (.+)$/iu],
  ['people.partner', /^(?:my partner lives in|mein partner wohnt in) (.+)$/iu],
];

export function familySlot(statement: string): Slot | undefined {
  const fact = family.find(([, en, de]) => en.test(statement) || de.test(statement));
  if (fact) return fact[0];
  const [detail, city] = statement.split(' in ', 2);
  if (detail && city && statement === `${detail} in ${city}`) {
    const withCity = family.find(([slot, en, de]) => slot !== 'people.partner' && (en.test(detail) || de.test(detail)));
    if (withCity && isLocality(city)) return withCity[0];
  }
  return familyPlace.find(([, pattern]) => {
    const place = pattern.exec(statement)?.[1];
    return place && isLocality(place);
  })?.[0];
}

// These values are enumerations or bounded numbers. Broader classification rules in picker.ts
// can still help find memories for a manual Add.
const minutes = '(?:[5-9]|[1-9][0-9]|1[01][0-9]|120)';
const language = String.raw`(?:typescript|javascript|python|rust|go|java|kotlin|swift|ruby|sql|c\+\+|node\.js|react|vue|svelte|postgresql)`;
const tests = '(?:vitest|jest|pytest|playwright|junit|rspec|cypress|unittest)';
const experience = '(?:software development|product design|ux design|technical writing|teaching|data analysis|project management)';
const erfahrung = '(?:softwareentwicklung|produktdesign|ux-design|technischer dokumentation|unterricht|datenanalyse|projektmanagement)';
const programmes = '(?:miles (?:&|and|und) more|flying blue|aeroplan|avios|mileageplus|bahnbonus|world of hyatt|marriott bonvoy|hilton honors)';
const enDays = '(?:weekdays|weekends|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays)';
const deDays = '(?:werktags|unter der woche|am wochenende|montags|dienstags|mittwochs|donnerstags|freitags|samstags|sonntags)';
const enTime = '(?:[1-9]|1[0-2])(?::[0-5][0-9])? ?(?:am|pm)';
const deTime = '(?:[01]?[0-9]|2[0-3])(?::[0-5][0-9])? uhr';
const shoeSize = String.raw`(?:(?:[3-4][0-9]|5[0-2])|(?:[3-9]|1[0-6])(?:\.5)?)`;
const deShoeSize = '(?:[3-4][0-9]|5[0-2])(?:[,.]5)?';
const foodExclusion = '(?:any meat|pork|beef|meat|fish|seafood|mushrooms|olives|spicy food)';
const essenAusschluss = '(?:kein (?:fleisch|schweinefleisch|rindfleisch|scharfes essen)|keinen fisch|keine (?:meeresfrüchte|pilze|oliven))';
const dietExclusions = `(?:i (?:don't eat|do not eat|never eat|avoid) ${foodExclusion}(?: (?:or|and) ${foodExclusion}){0,2}|ich esse ${essenAusschluss}(?: und ${essenAusschluss}){0,2}|ich (?:meide|vermeide) (?:scharfes essen|fleisch|schweinefleisch|rindfleisch|fisch|meeresfrüchte|pilze|oliven))`;
const singlePork = String.raw`(?!(?=.*\b(?:pork|schweinefleisch)\b).*\b(?:and|or|und)\b)`;
export const manuallyAddedDietExclusions = new RegExp(`^${dietExclusions}$`, 'iu');

export const everydayAutomaticRules: readonly [Slot, RegExp][] = [
  ['food.diet', /^(?:(?:i(?: am|'m) (?:a )?|i (?:eat|cook) )(?:vegetarian|vegan|pesc[ae]tarian|flexitarian|plant-based)|ich (?:bin (?:vegetarier(?:in)?|veganer(?:in)?|pescetarier(?:in)?|flexitarier(?:in)?)|(?:esse|koche|ernähre mich) (?:vegetarisch|vegan|pescetarisch|flexitarisch)))$/iu],
  ['food.diet', /^ich lebe (?:vegan|vegetarisch)$/iu],
  ['food.diet', new RegExp(`^${singlePork}${dietExclusions}$`, 'iu')],
  ['travel.room', /^(?:i prefer (?:quiet hotel rooms|hotel rooms (?:with (?:a balcony|a sea view|twin beds|a double bed)|on a high floor))|ich bevorzuge (?:ruhige hotelzimmer|hotelzimmer (?:mit (?:balkon|meerblick|einzelbetten|doppelbett)|in einem oberen stockwerk)))$/iu],
  ['travel.sights', /^(?:i (?:like visiting|prefer to visit) (?:art museums|castles|botanical gardens|historic old towns|architecture museums) (?:when i travel|on trips)|ich besuche auf reisen gern (?:kunstmuseen|burgen|botanische gärten|historische altstädte|architekturmuseen))$/iu],
  ['travel.pace', /^(?:i prefer (?:a relaxed pace when i travel|slow travel|(?:one|two|three|[1-3]) activities? a day on trips)|ich bevorzuge (?:ein gemütliches reisetempo|langsames reisen|(?:eine|zwei|drei|[1-3]) aktivitäten? pro tag auf reisen))$/iu],
  ['travel.hotel_budget', /^(?:i prefer (?:budget hotels|hotels under [€$£][1-9]\d{0,3}(?: a night| per night)?)|ich bevorzuge (?:günstige hotels|hotels unter [1-9]\d{0,3} (?:euro|€)(?: pro nacht)?))$/iu],
  ['travel.loyalty', new RegExp(`^(?:i (?:use|collect points with|am a member of) ${programmes}|ich (?:nutze ${programmes}|sammle punkte (?:mit|bei) ${programmes}|bin mitglied bei ${programmes}))$`, 'iu')],
  ['food.cook_time', new RegExp(`^(?:i (?:have ${minutes} minutes to cook|cook meals in (?:under )?${minutes} minutes)|ich (?:habe ${minutes} minuten zum kochen|koche in (?:unter )?${minutes} minuten))$`, 'iu')],
  ['work.review', /^(?:i prefer (?:small pull requests|small code reviews|reviewing small changes|one change per pull request)|ich bevorzuge (?:kleine pull requests|kleine code-reviews|eine änderung pro pull request))$/iu],
  ['work.stack', new RegExp(`^(?:i (?:code|program|work) (?:in|with) ${language}(?:(?: and|,|, and) ${language}){0,2}|ich (?:programmiere in|arbeite mit) ${language}(?:(?: und|,) ${language}){0,2})$`, 'iu')],
  ['work.testing', new RegExp(`^(?:i (?:write tests with|run tests with) ${tests}|ich (?:schreibe tests mit|teste mit) ${tests}|i use ${tests} for tests|ich nutze ${tests} für tests)$`, 'iu')],
  ['work.experience', new RegExp(`^(?:i have [1-9][0-9]? years? of experience in ${experience}|ich habe [1-9][0-9]? jahre? erfahrung in ${erfahrung})$`, 'iu')],
  ['work.rituals', /^(?:i (?:have|attend) (?:a daily standup|a weekly retrospective|weekly sprint planning)|ich (?:habe (?:ein tägliches standup|eine wöchentliche retrospektive|eine wöchentliche sprintplanung)|nehme täglich am standup teil))$/iu],
  ['shopping.laptop', /^(?:i prefer (?:lightweight laptops|(?:13|14|15|16)-inch laptops|laptops with (?:a matte screen|a backlit keyboard))|ich bevorzuge (?:leichte laptops|(?:13|14|15|16)-zoll-laptops|laptops mit (?:mattem bildschirm|beleuchteter tastatur)))$/iu],
  ['shopping.shoe_size', new RegExp(String.raw`^(?:my shoe size is (?:EU |UK |US )?${shoeSize}|i wear size ${shoeSize} shoes|ich (?:habe|trage) schuhgröße ${deShoeSize}|meine schuhgröße ist ${deShoeSize})$`, 'iu')],
  ['shopping.fabric', /^(?:i prefer (?:cotton|linen|wool|denim|silk) (?:clothing|clothes)|ich bevorzuge kleidung aus (?:baumwolle|leinen|wolle|denim|seide))$/iu],
  ['shopping.headphones', /^(?:i prefer (?:wired|wireless|over-ear|on-ear|noise-cancelling) headphones|ich bevorzuge (?:kabelgebundene|kabellose|ohrumschließende|aufliegende) kopfhörer|ich bevorzuge kopfhörer mit geräuschunterdrückung)$/iu],
  ['shopping.host_gift', /^(?:i (?:usually |always )?bring (?:flowers|chocolates|tea) (?:as a host gift|for my hosts)|ich bringe (?:meistens |immer )?(?:blumen|pralinen|tee) als gastgeschenk mit)$/iu],
  ['activities.home_equipment', /^(?:i have (?:dumbbells|resistance bands|a yoga mat|a kettlebell|a pull-up bar|an exercise bike) at home|ich habe (?:kurzhanteln|widerstandsbänder|eine yogamatte|eine kettlebell|eine klimmzugstange|einen heimtrainer) zu hause)$/iu],
  ['schedule.availability', new RegExp(`^(?:i(?: am|'m) (?:free|available) (?:(?:(?:after|before|from) ${enTime} )?on ${enDays}|(?:on )?${enDays} after ${enTime})|ich (?:bin ${deDays} (?:(?:ab|vor) ${deTime} )?frei|habe ${deDays}(?: (?:ab|vor) ${deTime})? zeit|habe (?:ab|vor) ${deTime} ${deDays} zeit))$`, 'iu')],
  ['education.course', /^(?:i (?:study|am studying|'m studying|am taking a course in|'m taking a course in) (?:mathematics|maths|statistics|history|art history|physics|chemistry|biology|computer science|design|photography|literature)|ich (?:lerne|studiere|mache einen kurs in) (?:mathematik|statistik|geschichte|kunstgeschichte|physik|chemie|biologie|informatik|design|fotografie|literatur))$/iu],
];
