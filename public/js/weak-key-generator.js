/* KEYFLOW — Passage Library, Guided Lessons & Weak-Key Drill Generator */

window.KEYFLOW = window.KEYFLOW || {};

(function () {
  const PASSAGES = {
    beginner: [
      "sunlight fills the quiet room as steady hands move across the keys with calm rhythm and clear focus every single morning",
      "good habits grow when small steps repeat each day until fingers find the right letter without looking down at the board",
      "learning to type smoothly is like playing an easy tune where each note flows cleanly into the next without rushing",
      "take a deep breath keep your wrists level and let your fingers return lightly to the home row after every word"
    ],
    intermediate: [
      "precision always outperforms frantic speed because consistent accuracy builds muscle memory that scales naturally into fast typing",
      "software teams rely on clear communication and rapid iteration where clean typing helps turn fresh ideas into working tools",
      "tracking character mistakes reveals subtle patterns such as reaching too far for upper keys or confusing adjacent vowels",
      "every deliberate practice session strengthens finger independence and reduces hesitation on tricky letter combinations"
    ],
    advanced: [
      "diagnostic telemetry transforms raw keystrokes into actionable coaching: isolating confused bigrams, finger fatigue, and rhythm variance",
      "architecting resilient distributed services demands crisp focus—balancing throughput, latency budgets, and fault-tolerant state transitions",
      "when unexpected punctuation interrupts rapid prose, deliberate slowdown preserves unbroken streaks and prevents cascading corrections",
      "cognitive load drops dramatically once touch-typing reflexes automate word-level chunking across complex technical vocabulary"
    ],
    expert: [
      "async function syncMetrics(payload: Record<string, number>) { return Object.entries(payload).filter(([, v]) => v > 0.045); }",
      "Quixotic typists conquer juxtaposition puzzles! Zero-latency rhythm [99.4% accuracy] outpaces 120+ WPM bursts with 0 regressions.",
      "const stream = new EventSource('/api/events'); stream.addEventListener('race_update', ({ data }) => renderTrack(JSON.parse(data)));",
      "Cryptographic HMAC-SHA256 digests verify session tokens (32-byte entropy) while WAL-mode SQLite handles concurrent telemetry writes."
    ]
  };

  const LESSONS = [
    {
      id: 'lesson-1',
      title: 'Lesson 1: Home Row Anchor (A S D F • J K L ;)',
      subtitle: 'Build muscle memory on the core resting position without moving off the center row.',
      targetWpm: 25,
      targetAcc: 92,
      text: "asdf jkl; fjdk slaj ask lad fall sad dad flask salad jaffar; a lad asks a dad; all falls add; ask a sad lass; fall flask salad;"
    },
    {
      id: 'lesson-2',
      title: 'Lesson 2: Home + Top Row Reach (Q W E R T • Y U I O P)',
      subtitle: 'Practice clean upward finger extensions while returning to the home row.',
      targetWpm: 35,
      targetAcc: 92,
      text: "quiet power typed write route query your true spirit; we try to write pure poetry; you require quiet effort to type faster; proper work pays off;"
    },
    {
      id: 'lesson-3',
      title: 'Lesson 3: Bottom Row Precision (Z X C V B • N M , . /)',
      subtitle: 'Master downward reaches with index, middle, ring, and pinky coordination.',
      targetWpm: 40,
      targetAcc: 93,
      text: "calm zebras move swiftly across vibrant valleys, mixing crisp cadence and nimble balance. zero excuses, maximum focus, clean rhythm every time."
    },
    {
      id: 'lesson-4',
      title: 'Lesson 4: Numbers & Shift Symbols (1-0, ! @ # $ % & *)',
      subtitle: 'Train top-number row reaches and coordinated Shift key alternation.',
      targetWpm: 38,
      targetAcc: 90,
      text: "Order #4082 shipped at 09:45 AM with 100% status! Verify user_07@keyflow.dev (tier #2) & allocate $250.00 -> budget [2026-Q4]."
    },
    {
      id: 'lesson-5',
      title: 'Lesson 5: Code & Punctuation Flow ({ } [ ] : ; =>)',
      subtitle: 'Develop high-accuracy fluency for programming syntax and technical writing.',
      targetWpm: 45,
      targetAcc: 93,
      text: "const keyflow = { speed: 95, accuracy: 98.5, focus: true }; if (keyflow.accuracy >= 95) { unlock('Flow Master'); } return keyflow;"
    }
  ];

  const WORD_BANK = (
    "about above across action after again against almost alone along already also always among another answer around " +
    "because become before begin behind believe below between beyond both break bring build built business " +
    "called capture carbon center certain change charge check cipher circuit clarity clean clear close cluster code " +
    "commit common complete compute concept confirm connect control convert corner correct could course craft create crisp " +
    "crystal cyber cycle daily data debug decode define degree deliver depth design detail detect device diamond digital " +
    "direct display diverge doctor double draft dream drift drive dynamic early earth echo edge effect effort either " +
    "electric element elevate emerge empire enable encode energy engine enhance enough ensure enter entire equal error " +
    "escape essence even event every exact example exceed excite execute exercise expand expect expert explain explore " +
    "express extend extra fabric factor fairly family famous faster feature feedback fiber field filter final finger " +
    "finish flame flash flight float flow fluid focus follow force forest forget form format forward found frame fresh " +
    "friend front future galaxy gather gauge general genius gentle gesture giant glance glide global glow golden grace " +
    "grade grand grant graph grasp great green ground group growth guard guess guide habit handle happen harbor harmony " +
    "health heart heavy height helper hidden highlight history hollow honest horizon hosted human humble humor hybrid " +
    "ignite image impact import improve include index induce infant inform input insight inspire install intact intend " +
    "intent invest invite inward island issue jacket jargon jersey jitter joiner journal journey joyful judge juggle " +
    "junior justice keen kernel keyboard kinetic kingdom knight know label labor ladder laptop laser later launch layer " +
    "leader learn legacy legend length lesson letter level liberty light limit linear liquid listen little local logic " +
    "lonely longer lookout loop loose loyal lucky lunar luxury machine magnet maiden main major maker manage manner " +
    "manual margin marine marker market marvel master matrix matter maximum maybe meadow measure media melody member " +
    "memory mental mentor mercy merge merit message metal method metric middle mighty mimic mindful minimal minor " +
    "minute mirror mission mobile model modern modest module moment monitor monkey monster month moral motion motive " +
    "motor mountain mouse movement movie multiple muscle museum music mutual mystery mythic narrow nation native nature " +
    "nearby nearly neatness needle negative neighbor neither nerve network neutral never newer nicely nimble noble " +
    "nobody noise normal north notable notice notion novel number object obtain obvious ocean octave offer office " +
    "often olive onward open operate opinion oppose optic option orange orbit order organ orient origin other outer " +
    "output outside overall overcome overlap oversee owner oxygen pace packet paddle page palace panel panic paper " +
    "parade parcel parent parker parse partial partner passage passion passive patch path patrol pattern pause peace " +
    "peach peak pearl pedal pencil people percent perfect perform perhaps period permit person phase phone photo " +
    "phrase physical piano pickup picture piece pilot pioneer pitch pixel place plain plan planet plant plastic plate " +
    "player please plenty plight plot plug plural pocket poem poet point poison polish polite pond pool poor popular " +
    "portal portion portrait pose position positive possess possible post posture potato potent pouch pound powder " +
    "power practice praise pray preach precise predict prefer prepare present preserve press pretty prevent price " +
    "pride primary prime prince print prior prism prison privacy private prize problem proceed process produce " +
    "product profile profit program project promise promote prompt proof proper protect protein proud prove provide " +
    "public publish pulse punch pupil pure purple purpose pursue push puzzle python quality quarter quartz queen " +
    "query quest question quick quiet quilt quirk quite quiver quiz quote rabbit race radar radial radio radius " +
    "raise rally random range rapid rare rather ratio reach react read ready real realm reason rebel recall receive " +
    "recent recipe record recover recruit reduce refer refine reflect reform refresh refuse regard region register " +
    "regret regular reject relate relax release relevant reliable relief rely remain remark remedy remember remind " +
    "remote remove render renew repair repeat replace reply report represent request require rescue research " +
    "reserve reside resign resist resolve resort resource respect respond rest restore result retail retain retire " +
    "return reveal review revise revive reward rhythm ribbon rich ride ridge rifle right rigid rigor ring ripple " +
    "rise risk ritual rival river road roar roast robot robust rocket rodeo rogue role roll roman roof room root " +
    "rope rose rotate rough round route routine royal rubber rude rugby ruin rule rumble rumor runner rural rush " +
    "rustic sacred saddle safe saga sail saint salad salary sale salon salt salute salvage sample sand sanity " +
    "satisfy sauce sauna save savor scale scan scare scarf scene scent schedule scheme scholar school science " +
    "scope score scout scrap scratch screen script scroll scrub sculpt seal search season seat second secret " +
    "section sector secure seed seek seem segment seize select self sell senate send senior sense sentence separate " +
    "sequence serene series serious servant serve service session settle seven several severe shade shadow shaft " +
    "shake shallow shame shape share shark sharp shatter shave shear shed sheep sheer sheet shelf shell shelter " +
    "shield shift shine shiny ship shirt shock shoe shoot shop shore short shot should shoulder shout shove show " +
    "shower shred shriek shrine shrink shrug shuffle shut shuttle shy sibling sick side siege sight sign signal " +
    "silent silk silly silver similar simple simply since sincere sing single sink siren sister site situate " +
    "sixteen sixth sixty size skate sketch ski skill skim skin skip skirt skull sky slab slack slam slant slap " +
    "slash slate slave sled sleek sleep sleet sleeve slice slick slide slight slim slime sling slip slit slogan " +
    "slope slot slow slug slump slush small smart smash smear smell smile smirk smoke smooth snack snag snail " +
    "snake snap snare snarl snatch sneak sneer sniff snip snore snout snow snug soak soap soar sober soccer " +
    "social socket soda sofa soft soil solar sold soldier sole solid solo solve somber some somehow someone " +
    "something sometimes somewhat somewhere son song sonic soon soothe sophisticate sorry sort soul sound soup " +
    "source south space spade span spare spark sparse spasm spawn speak spear special species specific speck " +
    "spectacle speech speed spell spend sphere spice spider spike spill spin spine spiral spirit spite splash " +
    "splendid splice split spoil spoke sponge sponsor spoof spook spool spoon sport spot spout sprain sprawl " +
    "spray spread spree sprig spring sprint sprout spruce spur spurn squad square squash squat squeak squeal " +
    "squeeze squid squint squirm squirt stab stable stack stadium staff stage stagger stain stair stake stale " +
    "stalk stall stamp stand standard staple star starch stare stark start starve state static station statue " +
    "status stay steady steak steal steam steel steep steer stem step stereo stern stew stick stiff stifle " +
    "still stilt sting stink stint stir stitch stock stoic stoke stole stomach stone stood stool stoop stop " +
    "storage store stork storm story stout stove stow strain strait strand strange strap straw stray streak " +
    "stream street strength stress stretch strict stride strike string strip stripe strive stroke stroll strong " +
    "struck structure struggle strum strut stub stubble stubborn stuck stud student studio study stuff stumble " +
    "stump stun stungunk stunt stupid sturdy style subdue subject submit subset subtle subtract suburb succeed " +
    "success such suck sudden suffer suffice sugar suggest suit suite sulfur sullen sultry sum summary summer " +
    "summit summon sun sundae Sunday sundry sunflower sung sunk sunlight sunny sunrise sunset sunshine super " +
    "superb superior supervise supper supply support suppose supreme sure surface surge surgeon surplus surprise " +
    "surrender surround survey survive suspect suspend sustain swallow swamp swan swap swarm swatch sway swear " +
    "sweat sweater sweep sweet swell swept swift swim swine swing swipe swirl switch swivel swoon swoop sword " +
    "swore sworn swung symbol symmetry sympathy symptom sync syndrome synergy syntax synth syrup system " +
    "table tablet tackle tact tactic tag tail tailor take tale talent talk tall tame tangle tank tap tape target " +
    "tariff tart task taste tattoo taught taunt tavern tax taxi teach team tear tease tech tedious teen teeth " +
    "telegraph telemetry telephone telescope tell temper temple tempo temporary tempt ten tenant tend tender " +
    "tennis tenor tense tent tenth term terminal terrain terrible terrific territory terror test text texture " +
    "thank that thaw theater theft theme then theory therapy there thermal these thesis they thick thief thigh " +
    "thin thing think third thirst thirteen thirty this thorn thorough those though thought thousand thread " +
    "threat three threshold threw thrift thrill thrive throat throb throne throng throttle through throw thrust " +
    "thud thug thumb thump thunder Thursday thus thwart tick ticket tickle tide tidy tie tiger tight tile " +
    "till tilt timber time timid tin tingle tinker tinsel tint tiny tip tiptoe tire tissue title toast tobacco " +
    "today toddler toe together toil token told tolerate toll tomato tomb tomorrow ton tone tongue tonight " +
    "took tool toot tooth top topic topple torch tore torment tornado torpedo torrent tortoise toss total " +
    "totem touch tough tour tourist tournament tow toward towel tower town toxic toy trace track tract trade " +
    "tradition traffic tragedy trail train trait tram tramp trance tranquil transact transfer transform transit " +
    "translate transmit transparent transplant transport trap trash travel tray tread treasure treat treaty " +
    "tree trek tremble tremendous trend trial tribe trick trickle tried trifle trigger trim trinity trio trip " +
    "triple triumph trivial troll troop trophy tropical trot trouble trough troupe trouser trout truce truck " +
    "trudge true truly trump trumpet trunk trust truth try tub tube tuck Tuesday tuft tug tulip tumble tummy " +
    "tumor tuna tune tunnel turban turbine turf turkey turmoil turn turnip turret turtle tusk tutor tux tweed " +
    "tweet twelve twenty twice twig twilight twin twine twinge twinkle twirl twist twitch two tycoon type " +
    "typical tyrant ugly ultimate umbrella umpire unable unaware uncle uncover under undergo understand " +
    "undertake undo uneasy uneven unfair unfold unhappy uniform unify union unique unit unite universe " +
    "unknown unless unlike unlikely unload unlock unlucky unmask unpack unpleasant unplug unreal unrest " +
    "unsafe unseen unselfish unsettled unsigned unskilled unstable unsteady untie until untold untouched " +
    "untrue unused unusual unveil unwilling unwind unwise unworthy unwrap up update upgrade uphold upon " +
    "upper upright uproar upset upside upstairs upstart upstream uptake uptown upward urban urge urgent " +
    "usage use useful useless user usher usual utensil utility utilize utmost utter vacant vacate vacation " +
    "vaccine vacuum vague vain vale valid valley valor value valve vampire van vandal vanish vanity vanquish " +
    "vapor variable variant variety various varnish vary vase vast vault vector veer vegan vegetable vehicle " +
    "veil vein velocity velvet vendor veneer venom vent venture venue verb verdict verge verify verse version " +
    "versus vertex vertical very vessel vest veteran veto vex via viable vibrant vibrate vicar vice vicinity " +
    "vicious victim victor victory video view vigil vigor Viking vile villa village villain vine vinegar " +
    "vineyard vintage violate violent violet violin viper viral virgin virtual virtue virus visa visible " +
    "vision visit visitor visor vista visual vital vitamin vivid vocal vocation vodka vogue voice void " +
    "volatile volcano volley volt volume volunteer vomit vote vouch vow vowel voyage vulgar vulnerable " +
    "vulture wade wafer waffle wag wage wager wagon waist wait waiter waive wake walk wall wallet wallop " +
    "wallow walnut walrus waltz wand wander wane want war ward warden wardrobe warehouse warfare warm warmth " +
    "warn warp warrant warrior wart wary wash wasp waste watch water waterfall watt wave waver wax way weak " +
    "wealth weapon wear weary weather weave web wed wedding wedge Wednesday weed week weekend weekly weep " +
    "weigh weight weird welcome weld welfare well went wept were west western wet whale wharf what wheat " +
    "wheel wheeze when where whereas whereby whether which whiff while whim whimper whimsical whine whinny " +
    "whip whir whirlwhisker whisper whistle white whittle who whoever whole whom whose why wick wicked " +
    "wicker wicket wide widen widow width wield wife wig wiggle wild wilderness wildlife wile will willing " +
    "willow wilt wily wimp win wince winch wind window windy wine wing wink winner winter wipe wire wiry " +
    "wisdom wise wish wisp wistful wit witch with withdraw wither withhold within without witness witty " +
    "wizard wobble woe woke wolf woman women won wonder wonderful woo wood wooden woodpecker wool word " +
    "work worker world worm worn worry worse worship worst worth worthy would wound wove woven wow wrack " +
    "wrap wrath wreak wreath wreck wren wrench wrest wrestle wretch wriggle wring wrinkle wrist write " +
    "writer writhe writing written wrong wrote wrung wry yacht yak yam yank yard yarn yawn year yearly " +
    "yearn yeast yell yellow yelp yes yesterday yet yield yodel yoga yogurt yoke yolk yonder you young " +
    "your yourself youth yowl yule zap zeal zealot zebra zenith zero zest zigzag zinc zing zipper zodiac " +
    "zombie zone zoo zoom zucchini"
  ).split(/\s+/);

  function getPassage(difficulty = 'intermediate') {
    const pool = PASSAGES[difficulty] || PASSAGES.intermediate;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function generateWeakKeyDrill(weakKeys = [], weakBigrams = [], wordCount = 34) {
    const cleanKeys = weakKeys
      .map((k) => String(k).toLowerCase())
      .filter((k) => k && k.length === 1 && k !== ' ');
    const cleanBigrams = weakBigrams
      .map((b) => String(b).toLowerCase())
      .filter((b) => b.length === 2);

    if (cleanKeys.length === 0 && cleanBigrams.length === 0) {
      return "the quick cyan fox jumps cleanly over steady rhythm drills while building accurate finger reflexes across every key";
    }

    const scored = WORD_BANK.map((w) => {
      let score = 0;
      for (let i = 0; i < cleanKeys.length; i++) {
        const k = cleanKeys[i];
        const weight = (cleanKeys.length - i) * 3;
        for (const ch of w) {
          if (ch === k) score += weight;
        }
      }
      for (const bg of cleanBigrams) {
        if (w.includes(bg)) score += 10;
      }
      return { w, score };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    const topPool = scored.slice(0, Math.max(25, Math.min(80, scored.length))).map((x) => x.w);
    if (!topPool.length) return getPassage('intermediate');

    const picked = [];
    for (let i = 0; i < wordCount; i++) {
      picked.push(topPool[Math.floor(Math.random() * Math.min(topPool.length, 45))]);
    }
    return picked.join(' ');
  }

  window.KEYFLOW.passages = {
    PASSAGES,
    LESSONS,
    getPassage,
    generateWeakKeyDrill,
  };
})();
