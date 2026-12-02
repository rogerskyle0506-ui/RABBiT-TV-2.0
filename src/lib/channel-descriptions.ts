// src/lib/channel-descriptions.ts
/**
 * ============================================================================
 * RABBiT TV — REGIONAL IDENTITY & LOCATION-AWARE CHANNEL METADATA ENGINE v2
 * ============================================================================
 * Eliminates generic duplicate descriptions across multi-market broadcast
 * families (Seven, Channel 9, 9Gem, 9Go!, 9Life, 9Rush, ABC TV, TVNZ, Pluto,
 * Plex, Samsung TV Plus, CBC, CTV, Global, BBC, etc.).
 *
 * Inspects channelId, canonical stream URL, groupTitle, and sourceHub to
 * derive:
 *  - Exact regional market (city, state/province, country, timezone)
 *  - Unmistakable regional display title (e.g. "Channel 9 Sydney (NSW)" vs
 *    "Channel 9 Melbourne (VIC)" vs "Channel 9 Gold Coast (QLD)")
 *  - Rich, market-specific description explaining local newsrooms, sports codes,
 *    and flagship programming
 *  - Graceful EPG program-slot helpers that omit missing fields cleanly
 */

import { getChannelCategory, getCategoryMeta } from "./channel-categories";

export type BroadcastRating = "TV-Y" | "TV-G" | "TV-PG" | "TV-14" | "TV-MA";

export interface ChannelRegionalContext {
  channelId?: string;
  url?: string;
  groupTitle?: string;
  sourceHub?: string;
}

export interface RegionalIdentity {
  regionCode: string;
  marketLabel: string; // e.g. "Sydney (NSW)"
  country: string; // e.g. "Australia"
  timezone: string; // e.g. "AEST/AEDT"
  localFlavor: string;
  sportsFocus?: string;
}

export interface ChannelProgramSlot {
  title: string;
  episodeTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  startTime?: string; // ISO-8601
  endTime?: string; // ISO-8601
  synopsis?: string;
  rating?: string;
  isLive?: boolean;
}

export interface ChannelRichMeta {
  name: string;
  displayTitle: string;
  category: string;
  categoryIcon: string;
  description: string;
  shortTagline: string;
  contentRating: BroadcastRating;
  vibeTags: string[];
  region?: RegionalIdentity;
  networkBrand?: string;
  isRadioFeed: boolean;
  isKidsSafe: boolean;
}

export const channelDescriptions: Record<string, string> = {
  "ThreeNow Sport 2": "Live sports coverage, high-energy athletic competitions, and tournament highlights.",
  HGTV: "Home remodeling, interior design, property renovation, and real estate showcases.",
  "CNN Headlines International": "Global news updates, breaking international headlines, and 24/7 current affairs coverage.",
  MovieSphere: "Feature-length cinema, blockbuster films, indie masterpieces, and curated movie collections.",
  "Below Deck Vault": "Reality drama following luxury charter yacht crews, guest demands, and high-seas adventures.",
  MythBusters: "Popular science experimentation testing urban legends, myths, and scientific theories.",
  "Warner Bros TV True Crime": "Gripping true crime investigations, forensic mysteries, and criminal justice documentaries.",
  "Warner Bros TV Paranormal": "Investigative series tracking supernatural anomalies, ghost hunts, and unexplained phenomena.",
  "Warner Bros TV Motorheads": "High-octane automotive builds, custom vehicle engineering, and racing culture.",
  "Warner Bros TV Deadliest Catch": "High-stakes commercial fishing docuseries battling treacherous open ocean conditions.",
  "Warner Bros TV House Hunters": "Global real estate hunting, home buying decisions, and property tours.",
  JuiceTV: "Music video hits, artist interviews, and round-the-clock pop culture entertainment.",
  J2: "Alternative music video blocks, indie tracks, and underground artist showcases.",
  "Big Rig": "Heavy-duty trucking adventures, transport documentaries, and highway journeys.",
  Melo: "Relaxed ambient music videos, smooth acoustic sessions, and visual soundscapes.",
  "The Groat": "Classic alternative music tracks, retro video blocks, and nostalgic hits.",
  "TVNZ 1": "Premier national news broadcasts, hit entertainment, documentary programming, and prestige drama.",
  "TVNZ 2": "Hit comedy series, reality television, youth programming, and popular films.",
  Three: "General entertainment network featuring hit reality formats, investigative journalism, and drama.",
  Bravo: "Lifestyle programming, reality docuseries, fashion, and pop culture entertainment.",
  "Whakaata Maori": "Cultural programming, bilingual features, community news, and documentary specials.",
  DUKE: "Action-packed entertainment, sports blocks, cult comedy series, and late-night features.",
  "Sky Open": "Free-to-air sports broadcasts, documentary features, and family entertainment.",
  RUSH: "High-energy action sports, motor racing, and extreme outdoor competition series.",
  "Te Reo": "Indigenous language programming, cultural documentaries, and historical features.",
  ThreePlus1: "Timeshifted broadcast replay of primary entertainment and prime-time lineups.",
  "Bravo PLUS 1": "One-hour delayed broadcast of reality series and lifestyle programming.",
  eden: "Nature documentaries, premium drama series, and high-quality factual entertainment.",
  "Al Jazeera": "Independent international news coverage, political discourse, and documentary reports.",
  "Trackside 1": "Live horse racing coverage, race previews, and thoroughbred racing events.",
  "Trackside 2": "Secondary harness and greyhound racing tracks, odds analysis, and live race feeds.",
  "Shine TV": "Inspirational family programming, faith-based broadcasts, and uplifting specials.",
  Firstlight: "Independent documentary features, cultural showcases, and morning broadcast feeds.",
  "Hope Channel": "Wholesome lifestyle programming, community health features, and spiritual enrichment.",
  "Parliament TV": "Live legislative proceedings, government debates, and civic committee coverage.",
  "Wairarapa TV": "Regional community stories, local event coverage, and regional features.",
  CH200: "Specialty broadcast test card, channel guides, and system feeds.",
  "Trackside Premier": "Elite championship racing fixtures, expert panels, and live race day analysis.",
  "TVSN Shopping": "Home shopping network featuring jewelry, electronics, homewares, and fashion items.",
  Seven: "Live national news, prime-time drama series, popular entertainment, and major sports.",
  "7two": "Classic television series, nostalgic drama blocks, lifestyle shows, and movies.",
  "7mate": "Action entertainment, comedy classics, rugged trade shows, and sports programming.",
  "7flix": "Feature films, lighthearted comedy series, and casual afternoon movie blocks.",
  "Channel 9": "National news bulletins, morning talk programs, reality entertainment, and drama.",
  "9Gem": "Classic drama series, vintage cinema, mystery programming, and sports broadcasts.",
  "9Go!": "Youth entertainment, animation series, sci-fi adventures, and comedy blocks.",
  "9Life": "Home renovation, real estate, relationship reality shows, and lifestyle features.",
  "9Rush": "Action-heavy adventure programming, extreme survival, and high-octane docuseries.",
  "Channel 9 (Norther Rivers)": "Regional news bulletins, community programming, and local broadcast feeds.",
  "Channel 9 (Newcastle)": "Regional news feeds, local current affairs, and entertainment broadcasts.",
  "ABC TV": "Comprehensive national news, educational programming, arts, and drama series.",
  "10": "Popular light entertainment, comedy panels, reality hits, and contemporary drama.",
  "10 Drama": "Binge-worthy dramatic series, suspense thrillers, and mystery programming.",
  "10 Comedy": "Hit comedy series, stand-up specials, and lighthearted sitcoms.",
  Nickelodeon: "Family animation, classic children's cartoon blocks, and youth entertainment.",
  "Snowy Mountains Television": "Alpine lifestyle features, outdoor adventure guides, and regional programming.",
  "Channel 31": "Independent community television, local arts, and cultural features.",
  "Channel 44": "Independent community media, local artistic productions, and cultural showcases.",
  "Seven Cairns": "Tropical regional news, local community features, and broadcast feeds.",
  "7flix Regional": "Regional movie blocks, comedy series, and light entertainment feeds.",
  "7two Regional": "Regional classic television series, drama programming, and lifestyle shows.",
  "7mate Regional": "Regional action entertainment, trade shows, and sports programming.",
  "Seven Mackay": "Regional news broadcasts, local features, and community updates.",
  "Seven Sunshine Coast": "Coastal regional lifestyle feeds, community programming, and news bulletins.",
  "Seven Rockhampton": "Regional news programs, local community features, and broadcast feeds.",
  "Seven Toowoomba": "Inland regional news feeds, community stories, and local event broadcasts.",
  "Seven Townsville": "Northern regional news bulletins, local programming, and community features.",
  "Seven Wide Bay": "Regional news coverage, local storytelling, and community broadcast feeds.",
  "Channel 9 (Gold Coast)": "Coastal regional news reports, local current affairs, and entertainment feeds.",
  "Channel 31 (Adelaide)": "Independent community media, local artistic productions, and cultural showcases.",
  "First Nations TV": "Indigenous cultural storytelling, community features, and music specials.",
  "Tourism TV": "Travel documentaries, destination guides, and adventure tourism showcases.",
  "Border Security Australia": "Customs inspection docuseries tracking airport security, border control, and cargo checks.",
  "Racing.com": "Thoroughbred racing analysis, live race meetings, tipping shows, and track updates.",
  "Hardcore Pawn": "Pawn shop reality series following high-stakes negotiations and unique customer items.",
  "Racing WA": "Western regional racing fixtures, track coverage, and harness racing updates.",
  "All Saints": "Medical drama series following hospital staff, patient care, and emergency response.",
  Mythbusters: "Science entertainment series debunking popular myths through large-scale experiments.",
  "Travel Australia": "Scenic travel adventures, road trip guides, and remote destination exploring.",
  "Air Crash Investigations": "Aviation disaster documentation, safety analysis, and NTSB investigation breakdowns.",
  "Better Homes And Gardens": "Home styling advice, gardening tutorials, cooking recipes, and DIY projects.",
  "The Yorkshire Vet": "Veterinary docuseries tracking rural animal care and country practice clinics.",
  "CSI Crime Scene Investigation": "Forensic science crime drama solving complex homicide mysteries.",
  "Mighty Machines": "Industrial engineering docuseries exploring heavy machinery, construction fleets, and technology.",
  "Ghost Hunters": "Paranormal investigation team scanning historic haunted locations for supernatural evidence.",
  "On The Case": "Investigative true-crime journalism unravelling mysterious criminal cases.",
  "Bondi Vet": "Veterinary care docuseries treating injured wildlife, pets, and emergency animal cases.",
  "Home and Away Classics": "Iconic coastal soap opera drama chronicling long-running character storylines.",
  "LIV Golf Replays": "Professional golf tournament replays, championship rounds, and player highlights.",
  "Water Rats": "Police procedural drama following maritime law enforcement units along the waterfront.",
  "7AFL": "Australian rules football matches, game analysis, sports talk, and player profiles.",
  "7NEWS Spotlight": "Investigative journalism specials, current affairs reporting, and deep-dive features.",
  "Wicked Tuna": "Commercial bluefin tuna fishing competition series battling rough seas and big catches.",
  "Winners & Losers": "Character-driven drama series following longtime friends navigating life changes.",
  "Surveillance Central": "Security camera footage compilation tracking real-life incidents, heists, and rescues.",
  "Outback Truckers": "Extreme long-haul trucking journeys across rugged remote terrain and harsh highways.",
  "Anglers Paradise": "Fishing adventure tips, deep-sea expeditions, and freshwater angling highlights.",
  "Trucking Hell": "Heavy vehicle recovery operations rescuing stranded trucks from treacherous roads.",
  "Judge Judy": "Arbitration-based court show resolving small-claims disputes with sharp rulings.",
  "All-Star Cinema": "Classic movie presentations, star-studded features, and timeless cinematic releases.",
  "Blue Light": "Community youth program features, police mentorship stories, and outreach highlights.",
  "Medical And Rescue": "Emergency response docuseries tracking paramedic teams, trauma care, and daring rescues.",
  "Blue Heelers": "Small-town police procedural drama tracking local law enforcement investigations.",
  "Kitchen Nightmares": "Culinary rescue docuseries turning around struggling restaurants and turbulent kitchens.",
  "A Country Practice": "Beloved rural drama series depicting country life, medical care, and community ties.",
  "True Crime Files": "Investigative documentary series examining notorious criminal files and cold cases.",
  "Antiques Road Trip": "Antique hunting adventure across the countryside searching for valuable collectibles.",
  "7Bravo": "Reality entertainment, compelling docuseries, and popular lifestyle television.",
  "Hells Kitchen": "High-pressure culinary competition putting aspiring chefs through intense kitchen challenges.",
  TVSN: "Live home shopping broadcast featuring designer products, electronics, and home goods.",
  "Escape to the Country": "Property search show helping families relocate from city living to rural estates.",
  "The Real Housewives VAULT": "Glamorous reality docuseries following affluent social circles and high-society drama.",
  "Cricket Gold": "Classic cricket match replays, historic test series, and legendary sporting moments.",
  "Botched VAULT": "Plastic surgery reality series documenting corrective medical procedures.",
  NCIS: "Naval criminal investigative service solving military-related crimes and conspiracies.",
  "24 Hours in A&E": "Observational documentary capturing high-pressure moments inside a major hospital unit.",
  "Million Dollar Listing VAULT": "Luxury real estate market docuseries showcasing high-end multi-million dollar properties.",
  "Bondi Rescue": "Lifeguard reality docuseries monitoring beach safety, water rescues, and ocean conditions.",
  Seinfeld: "Legendary observational sitcom following the daily misadventures of four friends.",
  "9Crime": "Gripping crime investigation series, forensic science, and mystery documentaries.",
  "The Block 24/7": "Continuous renovation reality series tracking couples competing to overhaul properties.",
  "Taronga 24/7": "Wildlife conservation docuseries following zoo keepers, animal care, and veterinary teams.",
  "BBC News": "International news service broadcasting global events, politics, and breaking reports.",
  "9Mystery&Paranormal": "Supernatural documentary series exploring eerie mysteries, ghosts, and strange anomalies.",
  "Married At First Sight": "Social experiment reality series matching singles who meet at the altar.",
  "BBC Top Gear": "Automotive entertainment series testing high-performance supercars and wild challenges.",
  "Dance Moms 24/7": "Competitive dance training docuseries following young dancers and studio dynamics.",
  LMN: "Suspenseful thriller films, dramatic mysteries, and edge-of-your-seat entertainment.",
  "Real Emergency": "Fast-paced emergency services docuseries tracking paramedics, fire rescue, and police.",
  H2: "Historical documentaries, archaeological discoveries, and factual series.",
  "60 Minutes Australia": "Investigative journalism program covering major international stories and profiles.",
  "BBC Antiques Roadshow": "Valuation experts assessing family heirlooms, collectibles, and historic treasures.",
  "BBC Comedy": "Classic British sitcoms, sketch comedy blocks, and humor programming.",
  "BBC Home & Garden": "Home improvement projects, interior design inspiration, and gardening guides.",
  "BBC Food": "Culinary arts programs, gourmet cooking tutorials, and masterclass recipe shows.",
  "WNBL 2026/27": "Professional women's basketball league matches, championship highlights, and sports feeds.",
  "The Graham Norton Show": "Celebrity chat show featuring comedic interviews, musical performances, and stories.",
  "MTV The Shores": "Reality television series following dynamic social groups and vacation culture.",
  "Thank God You're Here": "Improvisational comedy panel show testing quick-witted guest actors.",
  "Diagnosis Murder": "Medical mystery detective series solving complex homicides.",
  Becker: "Cynical medical sitcom following a sharp-tongued neighborhood doctor.",
  "8 Out Of 10 Cats": "Comedic panel show discussing current events, polls, and pop culture statistics.",
  "MTV Ridiculousness": "Viral internet video clip show featuring funny stunts, fails, and commentary.",
  "Have You Been Paying Attention?": "Comedic news quiz panel show testing contestant knowledge of weekly events.",
  "The Cheap Seats": "Satirical news comedy show reviewing weird and wonderful global headlines.",
  "Adult Animation": "Late-night animated comedy series tailored for mature audiences.",
  Rush: "Tactical police drama series following emergency response and tactical operations.",
  "rookie-blue": "Police drama series tracking ambitious rookie officers finding their footing.",
  Heartland: "Family drama series centered around a rural horse ranch and generational bonds.",
  "Prisoner: Cell Block H": "Classic dramatic series set within a women's correctional facility.",
  "Dallas Cowboy Cheerleaders: Making The Team": "Audition docuseries tracking dancers vying for a spot on the elite squad.",
  "Next Top Model": "Modeling competition series testing aspiring models through high-fashion challenges.",
  "Project Runway": "Fashion design competition series challenging designers with creative briefs.",
  MasterChef: "Culinary competition searching for top amateur cooking talent through intense challenges.",
  "World Of Survivor": "Strategic endurance reality game show testing outdoor survival and social alliances.",
  "The Only Way Is Essex": "Scripted reality series following glam lifestyles and social drama.",
  "Undercover Boss": "Corporate reality series where executives work undercover inside their own companies.",
  "Embarrassing Bodies": "Medical education series examining unusual health conditions and patient treatments.",
  "Highway Thru Hell": "Heavy recovery towing docuseries working in extreme winter mountain conditions.",
  COPS: "Observational law enforcement docuseries riding along with active police patrols.",
  "Medical Emergency": "Paramedic response docuseries handling urgent trauma and accident care.",
  "Deadly Women": "True crime documentary series profiling female murderers and criminal psychology.",
  "Crime Time": "Investigative true crime series exploring mysteries, interrogations, and forensics.",
  "Crime Hunters": "Cold case investigation series tracking missing evidence and fugitive manhunts.",
  "48 Hours": "Investigative journalism series focusing on gripping real-life mystery cases.",
  "True Stories": "Documentary series sharing powerful personal narratives and extraordinary events.",
  "Haunt TV": "Paranormal exploration series visiting haunted historical sites and spirits.",
  "Jamie Oliver": "Gourmet cooking shows featuring fast weeknight meals and creative recipes.",
  "Anthony Bourdain: Parts Unknown": "Travel and culinary documentary exploring diverse global cultures and kitchens.",
  Wildest: "Wildlife documentary series capturing untamed animal behaviors and habitats.",
  Shockwave: "Action compilation series featuring thrilling near-misses, rescues, and phenomena.",
  "History & Warfare": "Military history documentary series detailing major conflicts, battles, and strategy.",
  "Thriller Movies": "Suspenseful cinematic thrillers, edge-of-your-seat mysteries, and dramatic films.",
  Moviesphere: "Curated independent cinema, classic films, and theatrical entertainment.",
  "Nick Jr Club": "Educational children's programming, toddler shows, and playful animation.",
  "SpongeBob SquarePants": "Animated comedy series following an enthusiastic sea sponge and marine friends.",
  NickToons: "Classic animated cartoon blocks, slapstick humor, and family shows.",
  "NickToons 90s": "Nostalgic cartoon hits from the golden era of 90s animation.",
  NickTeen: "Youth-oriented sitcoms, teen drama series, and live-action entertainment.",
  "Gecko TV": "Regional lifestyle broadcasts, community features, and family programming.",
  YouTV: "Entertainment network featuring lifestyle shows, reality series, and talk formats.",
  SBS: "Multicultural news broadcasts, international feature films, and documentary specials.",
  SBS2: "Alternative youth programming, international music, and cutting-edge culture.",
  "SBS Food": "Global culinary journeys, international cooking shows, and food culture.",
  NITV: "Indigenous Australian storytelling, cultural features, news, and sports.",
  "SBS World Movies": "Acclaimed international cinema, foreign language masterpieces, and indie films.",
  "Koori Knockout": "Annual Indigenous rugby league tournament coverage and community sports.",
  "France 24": "International news network broadcasting global perspectives and current affairs.",
  euronews: "Multilingual European news service providing continuous headline updates.",
  Insight: "Current affairs panel discussion exploring personal stories and social issues.",
  Dateline: "International investigative journalism reporting on global human stories.",
  "FIFA+": "Global football documentation, match archives, player profiles, and tournament feeds.",
  "The Cook Up": "Daily culinary show featuring guest chefs whipping up quick, creative dishes.",
  "Planet Luke Nguyen": "Culinary travel adventure exploring exotic food markets and regional dishes.",
  "SBS Chill": "Ambient electronic music, relaxing visual soundscapes, and chillout audio feeds.",
  "SBS PopAsia": "Asian pop music hits, K-pop music videos, and artist features.",
  "SBS South Asian": "South Asian cultural music, community updates, and programming.",
  "SBS Arabic": "Arabic-language news broadcasts, cultural features, and talk programs.",
  "SBS Radio 1": "Multilingual audio broadcast featuring community news and cultural talk.",
  "SBS Radio 2": "International music radio, cultural features, and language programs.",
  "SBS Radio 3": "Specialty audio broadcasting covering global news and linguistic content.",
  "SBS Radio 4": "Diverse cultural radio programming, music tracks, and community reports.",
  "ABC Kids": "Educational children's television, trusted preschool series, and safe animation.",
  "ABC Family": "Family-friendly movies, entertaining series, and wholesome youth programming.",
  "ABC Entertains": "Lighthearted comedy series, general entertainment, and dramatic storytelling.",
  "ABC NEWS": "24-hour continuous national news reporting, politics, and global updates.",
  "ABC News in 90 Seconds": "Rapid-fire news brief summarizing top headlines of the day.",
  "ABC Business in 90 Seconds": "Quick financial brief covering market updates, economy news, and business.",
  "ABC Sport in 90 Seconds": "Fast-paced sports summary highlighting major game scores and athletic news.",
  "ABC Weather in 90 Seconds": "Concise national weather outlook, forecasts, and climate updates.",
  "Sky Racing #1": "Live thoroughbred horse racing coverage, race days, and betting guides.",
  "Sky Racing #2": "Harness racing action, track analysis, and competitive race loops.",
  "Sky Racing - Thoroughbred Central": "Dedicated thoroughbred racing programming, stable updates, and race cards.",
  "Bloomberg TV": "Global financial market analysis, business news, and economic forecasting.",
  "Sky News Now": "Live breaking news reporting, political commentary, and current events.",
  "GOOD.": "Uplifting lifestyle programming, inspiring community stories, and positive features.",
  "Redbull TV": "Extreme sports action, adventure sports, and high-octane documentary series.",
  "Channel News Asia (CNA)": "Asian economic updates, regional current affairs, and global news reporting.",
  "DW English": "European international news channel covering politics, culture, and global tech.",
};


// ─── Regional Market Directory (Derived from URL Slugs, IDs & Group Signals) ─

const REGIONAL_MARKETS: Record<string, RegionalIdentity> = {
  syd: {
    regionCode: "syd",
    marketLabel: "Sydney (NSW)",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Sydney Harbour & New South Wales metropolitan bulletins, state politics, and eastern seaboard prime-time",
    sportsFocus: "NRL rugby league, NSW Waratahs, Sydney Swans, and Harbour racing",
  },
  nsw: {
    regionCode: "nsw",
    marketLabel: "Sydney & NSW",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Sydney and New South Wales metro newsrooms, state affairs, and east-coast prime-time schedules",
    sportsFocus: "NRL Premiership, State of Origin NSW coverage, and Sydney cricket",
  },
  newcastle: {
    regionCode: "newcastle",
    marketLabel: "Newcastle & Hunter (NSW)",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Newcastle, Central Coast, and Hunter Valley regional news, coastal weather, and community reporting",
    sportsFocus: "Newcastle Knights NRL and Hunter Valley regional sports",
  },
  lismore: {
    regionCode: "lismore",
    marketLabel: "Northern Rivers (NSW)",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Lismore, Byron Bay, and Northern Rivers regional news, severe weather alerts, and coastal NSW updates",
    sportsFocus: "Northern NSW regional league and surf-coast sport",
  },
  mel: {
    regionCode: "mel",
    marketLabel: "Melbourne (VIC)",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Melbourne & Victorian metropolitan newsrooms, arts coverage, and southern capital prime-time",
    sportsFocus: "AFL football from the MCG, Australian Open tennis, and Spring Racing Carnival",
  },
  vic: {
    regionCode: "vic",
    marketLabel: "Melbourne & VIC",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Melbourne and Victoria statewide bulletins, Victorian parliament, and Melbourne prime-time schedules",
    sportsFocus: "AFL, Melbourne Cup racing, and Victorian cricket",
  },
  bri: {
    regionCode: "bri",
    marketLabel: "Brisbane (QLD)",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Brisbane & Southeast Queensland local news, subtropical weather, and Queensland prime-time (non-DST)",
    sportsFocus: "Brisbane Broncos & Maroons NRL, Brisbane Lions AFL, and Gabba cricket",
  },
  qld: {
    regionCode: "qld",
    marketLabel: "Brisbane & QLD",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Brisbane and Queensland statewide bulletins, regional weather tracking, and AEST prime-time",
    sportsFocus: "Queensland Maroons State of Origin, NRL, and Queensland turf racing",
  },
  goldcoast: {
    regionCode: "goldcoast",
    marketLabel: "Gold Coast (QLD)",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Gold Coast & Tweed surf-coast news, tourism updates, and local Southeast Queensland lifestyle reporting",
    sportsFocus: "Gold Coast Titans NRL, Suns AFL, and coastal surf events",
  },
  cns: {
    regionCode: "cns",
    marketLabel: "Cairns & Far North QLD",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Cairns, Tropical North Queensland, and Great Barrier Reef local news, cyclone watches, and regional bulletins",
    sportsFocus: "Far North Queensland rugby league and Cairns Taipans NBL",
  },
  mky: {
    regionCode: "mky",
    marketLabel: "Mackay & Whitsundays (QLD)",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Mackay, Whitsunday Coast, and Central Queensland resource & regional community news",
  },
  ssc: {
    regionCode: "ssc",
    marketLabel: "Sunshine Coast (QLD)",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Maroochydore, Noosa, and Sunshine Coast local news, coastal weather, and regional lifestyle features",
  },
  rky: {
    regionCode: "rky",
    marketLabel: "Rockhampton & Central QLD",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Rockhampton, Capricorn Coast, and Central Queensland regional bulletins and agricultural updates",
  },
  twb: {
    regionCode: "twb",
    marketLabel: "Toowoomba & Darling Downs (QLD)",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Toowoomba and Darling Downs inland regional news, rural weather, and community reporting",
  },
  tsv: {
    regionCode: "tsv",
    marketLabel: "Townsville & North QLD",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Townsville and North Queensland regional news, coastal weather, and local current affairs",
    sportsFocus: "North Queensland Cowboys NRL and Townsville regional sports",
  },
  wby: {
    regionCode: "wby",
    marketLabel: "Wide Bay & Bundaberg (QLD)",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Bundaberg, Hervey Bay, and Wide Bay-Burnett regional bulletins and local community coverage",
  },
  regionalqld: {
    regionCode: "regionalqld",
    marketLabel: "Regional Queensland",
    country: "Australia",
    timezone: "AEST",
    localFlavor: "Regional Queensland multi-channel broadcast feed covering coastal and inland QLD communities",
  },
  per: {
    regionCode: "per",
    marketLabel: "Perth (WA)",
    country: "Australia",
    timezone: "AWST",
    localFlavor: "Perth & Western Australia evening news, Indian Ocean weather, and west-coast time-shifted prime-time",
    sportsFocus: "West Coast Eagles & Fremantle Dockers AFL, Perth Scorchers cricket, and WA racing",
  },
  wa: {
    regionCode: "wa",
    marketLabel: "Perth & WA",
    country: "Australia",
    timezone: "AWST",
    localFlavor: "Perth and Western Australia statewide bulletins, resources & coast news, and AWST prime-time",
    sportsFocus: "WAFL, AFL from Optus Stadium, and Western Australian racing",
  },
  ade: {
    regionCode: "ade",
    marketLabel: "Adelaide (SA)",
    country: "Australia",
    timezone: "ACST/ACDT",
    localFlavor: "Adelaide & South Australia local bulletins, wine-region & festival coverage, and central-time prime-time",
    sportsFocus: "Adelaide Crows & Port Adelaide AFL from Adelaide Oval and SA motorsport",
  },
  sa: {
    regionCode: "sa",
    marketLabel: "Adelaide & SA",
    country: "Australia",
    timezone: "ACST/ACDT",
    localFlavor: "Adelaide and South Australia statewide news, local current affairs, and ACST/ACDT scheduling",
    sportsFocus: "SANFL, AFL at Adelaide Oval, and South Australian cricket",
  },
  act: {
    regionCode: "act",
    marketLabel: "Canberra (ACT)",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Canberra, Australian Capital Territory news, federal politics from Parliament House, and ACT regional affairs",
    sportsFocus: "Canberra Raiders NRL and Brumbies Super Rugby",
  },
  nt: {
    regionCode: "nt",
    marketLabel: "Darwin (NT)",
    country: "Australia",
    timezone: "ACST",
    localFlavor: "Darwin & Northern Territory Top End news, tropical wet/dry season weather, and Indigenous community stories",
  },
  hob: {
    regionCode: "hob",
    marketLabel: "Hobart (TAS)",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Hobart, Launceston, and Tasmania island-wide news, maritime weather, and Tasmanian current affairs",
  },
  tas: {
    regionCode: "tas",
    marketLabel: "Hobart & TAS",
    country: "Australia",
    timezone: "AEST/AEDT",
    localFlavor: "Tasmania statewide bulletins, southern ocean weather, and local cultural programming",
  },
  nz: {
    regionCode: "nz",
    marketLabel: "New Zealand",
    country: "New Zealand",
    timezone: "NZST/NZDT",
    localFlavor: "Aotearoa New Zealand national broadcast programming, Kiwi newsrooms, and NZ prime-time",
    sportsFocus: "All Blacks rugby, Super Rugby Pacific, Black Caps cricket, and NZ racing",
  },
  ca: {
    regionCode: "ca",
    marketLabel: "Canada",
    country: "Canada",
    timezone: "EST/PST",
    localFlavor: "Canadian national & regional feed tailored for Canadian viewers with North American prime-time",
    sportsFocus: "NHL hockey, CFL, NBA Raptors, and Canadian championship events",
  },
  us: {
    regionCode: "us",
    marketLabel: "United States",
    country: "United States",
    timezone: "ET/PT",
    localFlavor: "United States national feed carrying US prime-time lineups, breaking US news, and American studio catalogs",
    sportsFocus: "NFL, NBA, MLB, NHL, and US collegiate athletics",
  },
  uk: {
    regionCode: "uk",
    marketLabel: "United Kingdom",
    country: "United Kingdom",
    timezone: "GMT/BST",
    localFlavor: "United Kingdom national broadcast programming, British drama, comedy, and London newsrooms",
    sportsFocus: "Premier League football, Six Nations rugby, Wimbledon, and UK motorsport",
  },
  toronto: {
    regionCode: "toronto",
    marketLabel: "Toronto (ON)",
    country: "Canada",
    timezone: "EST/EDT",
    localFlavor: "Greater Toronto Area & Ontario news, weather, commuter traffic, and Eastern Time broadcasts",
    sportsFocus: "Toronto Maple Leafs, Raptors, Blue Jays, and Ontario sports",
  },
  vancouver: {
    regionCode: "vancouver",
    marketLabel: "Vancouver (BC)",
    country: "Canada",
    timezone: "PST/PDT",
    localFlavor: "Vancouver & British Columbia Pacific Coast news, regional weather, and Pacific Time broadcasts",
    sportsFocus: "Vancouver Canucks, Whitecaps FC, and West Coast sports",
  },
  montreal: {
    regionCode: "montreal",
    marketLabel: "Montreal (QC)",
    country: "Canada",
    timezone: "EST/EDT",
    localFlavor: "Montreal & Quebec regional journalism, arts, culture, and Eastern Time broadcasts",
    sportsFocus: "Montreal Canadiens and Quebec sports coverage",
  },
  calgary: {
    regionCode: "calgary",
    marketLabel: "Calgary (AB)",
    country: "Canada",
    timezone: "MST/MDT",
    localFlavor: "Calgary & Alberta Mountain Time news, energy/regional affairs, and prairie weather",
    sportsFocus: "Calgary Flames, Stampeders, and Western Canadian sports",
  },
};

const PARENT_BRAND_PROFILES: Array<{
  pattern: RegExp;
  brand: string;
  positioning: string;
}> = [
  {
    pattern: /^seven(\s|$)/i,
    brand: "Seven Network",
    positioning: "Flagship Seven Network broadcast featuring 7NEWS, prime-time Australian drama, reality hits, and major live sport",
  },
  {
    pattern: /^7two/i,
    brand: "Seven Network — 7two",
    positioning: "Seven's secondary channel dedicated to British mysteries, classic dramas, lifestyle favorites, and daytime cinema",
  },
  {
    pattern: /^7mate/i,
    brand: "Seven Network — 7mate",
    positioning: "Seven's high-energy action, comedy, automotive, outdoor adventure, and live sport sub-channel",
  },
  {
    pattern: /^7bravo/i,
    brand: "Seven Network — 7Bravo",
    positioning: "Seven's reality, pop-culture, true crime, and Bravo lifestyle entertainment network",
  },
  {
    pattern: /^channel\s*9/i,
    brand: "Nine Network",
    positioning: "Flagship Nine Network broadcast delivering 9News, Today, prime-time reality formats, drama, and championship sport",
  },
  {
    pattern: /^9gem/i,
    brand: "Nine Network — 9Gem",
    positioning: "Nine's classic cinema, acclaimed British drama, mystery series, and overflow major sporting events channel",
  },
  {
    pattern: /^9go!/i,
    brand: "Nine Network — 9Go!",
    positioning: "Nine's younger-skewing comedy, animation, sci-fi adventure, and blockbuster movie sub-channel",
  },
  {
    pattern: /^9life/i,
    brand: "Nine Network — 9Life",
    positioning: "Nine's 24/7 home renovation, architecture, real estate, food, and lifestyle entertainment channel",
  },
  {
    pattern: /^9rush/i,
    brand: "Nine Network — 9Rush",
    positioning: "Nine's adrenaline-charged survival, engineering, motoring, and extreme factual adventure channel",
  },
  {
    pattern: /^abc\s*tv$/i,
    brand: "ABC Australia",
    positioning: "Australia's public broadcaster delivering independent journalism, Australian drama, arts, and science programming",
  },
  {
    pattern: /^sbs/i,
    brand: "SBS Australia",
    positioning: "Multicultural public broadcaster showcasing world cinema, international news, culinary travel, and documentary features",
  },
];

function normalizeKey(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const NORMALIZED_DESC_INDEX: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(channelDescriptions)) {
    const norm = normalizeKey(k);
    if (norm && !map.has(norm)) {
      map.set(norm, v);
    }
  }
  return map;
})();

/**
 * Inspects channelId, stream URL slug, channel name, groupTitle, and sourceHub
 * to accurately detect the real regional market of a feed.
 */
export function detectChannelRegion(
  name: string,
  ctx?: ChannelRegionalContext
): RegionalIdentity | undefined {
  const cid = String(ctx?.channelId || "").toLowerCase();
  const url = String(ctx?.url || "").toLowerCase();
  const grp = String(ctx?.groupTitle || "").toLowerCase();
  const hub = String(ctx?.sourceHub || "").toLowerCase();
  const nm = String(name || "").toLowerCase();
  const combined = `${cid} ${url} ${nm} ${grp} ${hub}`;

  // 1. Specific sub-regional identifiers first (order matters: specific before state!)
  if (/(gold-coast|gold coast)/.test(combined)) return REGIONAL_MARKETS.goldcoast;
  if (/(newcastle)/.test(combined)) return REGIONAL_MARKETS.newcastle;
  if (/(lismore|northern rivers|norther rivers)/.test(combined)) return REGIONAL_MARKETS.lismore;
  if (/(-cns\b|cairns)/.test(combined)) return REGIONAL_MARKETS.cns;
  if (/(-mky\b|mackay)/.test(combined)) return REGIONAL_MARKETS.mky;
  if (/(-ssc\b|sunshine coast)/.test(combined)) return REGIONAL_MARKETS.ssc;
  if (/(-rky\b|rockhampton)/.test(combined)) return REGIONAL_MARKETS.rky;
  if (/(-twb\b|toowoomba)/.test(combined)) return REGIONAL_MARKETS.twb;
  if (/(-tsv\b|townsville)/.test(combined)) return REGIONAL_MARKETS.tsv;
  if (/(-wby\b|wide bay)/.test(combined)) return REGIONAL_MARKETS.wby;
  if (/(-regional\b|\bregional\b)/.test(combined) && /(brisbane|qld|7two|7mate|7flix)/.test(combined)) {
    return REGIONAL_MARKETS.regionalqld;
  }

  // 2. Canadian / North American city markers (for CBC / CTV / Global / Citytv / US locals)
  if (/\b(toronto|cblt|cfbt|citytv toronto)\b/.test(combined)) return REGIONAL_MARKETS.toronto;
  if (/\b(vancouver|cbubt|bc\b|british columbia)\b/.test(combined)) return REGIONAL_MARKETS.vancouver;
  if (/\b(montreal|cbmt|cbft|quebec)\b/.test(combined)) return REGIONAL_MARKETS.montreal;
  if (/\b(calgary|cbrt|alberta|edmonton)\b/.test(combined)) return REGIONAL_MARKETS.calgary;

  // 3. Australian capital / state feed codes from mjh / broadcast URLs
  if (/(-syd\b|\bsydney\b)/.test(combined)) return REGIONAL_MARKETS.syd;
  if (/(-nsw\b|\bnsw\b)/.test(combined)) return REGIONAL_MARKETS.nsw;
  if (/(-mel\b|\bmelbourne\b)/.test(combined)) return REGIONAL_MARKETS.mel;
  if (/(-vic\b|\bvictoria\b)/.test(combined)) return REGIONAL_MARKETS.vic;
  if (/(-bri\b|\bbrisbane\b)/.test(combined)) return REGIONAL_MARKETS.bri;
  if (/(-qld\b|\bqueensland\b)/.test(combined)) return REGIONAL_MARKETS.qld;
  if (/(-per\b|\bperth\b)/.test(combined)) return REGIONAL_MARKETS.per;
  if (/(-wa\b|\bwestern australia\b)/.test(combined)) return REGIONAL_MARKETS.wa;
  if (/(-ade\b|\badelaide\b)/.test(combined)) return REGIONAL_MARKETS.ade;
  if (/(-sa\b|\bsouth australia\b)/.test(combined)) return REGIONAL_MARKETS.sa;
  if (/(-act\b|\bcanberra\b)/.test(combined)) return REGIONAL_MARKETS.act;
  if (/(-nt\b|\bdarwin\b)/.test(combined)) return REGIONAL_MARKETS.nt;
  if (/(-hob\b|\bhobart\b)/.test(combined)) return REGIONAL_MARKETS.hob;
  if (/(-tas\b|\btasmania\b)/.test(combined)) return REGIONAL_MARKETS.tas;

  // 4. Country-level regional editions (Pluto CA vs US, Plex CA vs US, NZ, UK)
  if (/\b(nz|new zealand|tvnz|threenow|whakaata|wairarapa)\b/.test(combined)) {
    return REGIONAL_MARKETS.nz;
  }
  if (/(-ca\b|canada|plutotv_ca|plex_ca|samsungtvplus_ca|iptv-ca)/.test(combined)) {
    return REGIONAL_MARKETS.ca;
  }
  if (/(-us\b|\busa\b|united states|plutotv_us|plex_us|samsungtvplus_us|iptv-us)/.test(combined)) {
    return REGIONAL_MARKETS.us;
  }
  if (/(-uk\b|\buk\b|united kingdom|iptv-uk|\bbbc\b)/.test(combined)) {
    return REGIONAL_MARKETS.uk;
  }

  return undefined;
}

/**
 * Fixes known upstream typos (e.g. "Norther Rivers" -> "Northern Rivers") and
 * appends a crisp regional qualifier when a parent brand has multiple distinct
 * regional feeds (e.g. "Channel 9 Sydney (NSW)" vs "Channel 9 Melbourne (VIC)").
 */
export function buildRegionalDisplayTitle(
  rawName: string,
  ctx?: ChannelRegionalContext
): string {
  const cleaned = String(rawName || "Live Channel")
    .replace(/Norther Rivers/gi, "Northern Rivers")
    .trim();

  const region = detectChannelRegion(cleaned, ctx);
  if (!region) return cleaned;

  const isMultiRegionBrand =
    /^(seven|7two|7mate|channel\s*9|9gem|9go!|9life|9rush|abc\s*tv)$/i.test(cleaned);
  if (isMultiRegionBrand) {
    return `${cleaned} — ${region.marketLabel}`;
  }

  // Distinguish CA vs US editions of identical FAST channels (Pluto/Plex/Samsung)
  const src = `${ctx?.channelId || ""} ${ctx?.sourceHub || ""}`.toLowerCase();
  if (
    (region.regionCode === "ca" || region.regionCode === "us") &&
    /(pluto|plex|samsung)/.test(src) &&
    !new RegExp(`\\b(${region.regionCode}|canada|us|usa)\\b`, "i").test(cleaned)
  ) {
    return `${cleaned} (${region.regionCode.toUpperCase()})`;
  }

  return cleaned;
}

const MATURE_RATING_PATTERNS = [
  "adult",
  "deadly women",
  "true crime",
  "crime time",
  "crime hunters",
  "9crime",
  "48 hours",
  "csi",
  "cops",
  "botched",
  "embarrassing bodies",
  "hells kitchen",
  "kitchen nightmares",
  "prisoner",
  "ridiculousness",
  "24 hours in a&e",
  "medical emergency",
  "real emergency",
  "surveillance",
  "warfare",
  "paranormal",
  "ghost",
  "haunt",
  "thriller",
];

function estimateBroadcastRating(name: string, category: string): BroadcastRating {
  const lower = String(name || "").toLowerCase();
  if (lower.includes("nick jr") || lower.includes("abc kids")) return "TV-Y";
  if (category === "Kids & Family" || lower.includes("hope") || lower.includes("shine")) {
    return "TV-G";
  }
  if (lower.includes("adult animation")) return "TV-MA";
  if (MATURE_RATING_PATTERNS.some((p) => lower.includes(p))) return "TV-14";
  if (category === "News" || category === "Sports" || category === "Shopping & Special") {
    return "TV-G";
  }
  return "TV-PG";
}

function buildVibeTags(
  name: string,
  category: string,
  isRadio: boolean,
  region?: RegionalIdentity
): string[] {
  const lower = String(name || "").toLowerCase();
  const tags: string[] = [];

  if (region?.marketLabel) {
    tags.push(region.marketLabel);
  }
  if (isRadio) tags.push("Audio Stream");
  else tags.push("Live HD");

  if (lower.includes("24/7") || lower.includes("vault")) tags.push("24/7 Marathon");
  else if (lower.includes("90 seconds")) tags.push("Quick Brief");
  else if (lower.includes("movie") || lower.includes("cinema")) tags.push("Cinema");
  else if (lower.includes("crime") || lower.includes("cops") || lower.includes("csi")) {
    tags.push("True Crime");
  } else if (lower.includes("racing") || lower.includes("trackside")) {
    tags.push("Live Racing");
  } else if (lower.includes("food") || lower.includes("cook") || lower.includes("chef") || lower.includes("kitchen")) {
    tags.push("Culinary");
  } else if (lower.includes("news") || lower.includes("cnn") || lower.includes("bbc") || lower.includes("bloomberg")) {
    tags.push("Breaking News");
  } else if (category === "Kids & Family") {
    tags.push("Family Safe");
  } else {
    tags.push(getCategoryMeta(category).shortLabel);
  }

  return Array.from(new Set(tags)).slice(0, 3);
}

/**
 * Location-aware channel description resolver:
 * - Combines parent network positioning + exact regional market identity + local sports/newsroom focus
 * - Ensures two regional feeds of the same brand (e.g. Seven Sydney vs Seven Perth,
 *   Channel 9 Melbourne vs Channel 9 Gold Coast, ABC NSW vs ABC WA) ALWAYS produce
 *   clearly distinct, informative descriptions!
 */
export function getChannelDescription(
  name: string,
  ctx?: ChannelRegionalContext
): string {
  const cleanName = String(name || "").replace(/Norther Rivers/gi, "Northern Rivers").trim();
  if (!cleanName) {
    return "Live broadcast television feed.";
  }

  const region = detectChannelRegion(cleanName, ctx);
  const baseName = cleanName.split(" — ")[0].replace(/\s*\((CA|US|UK|AU|NZ)\)$/i, "").trim();
  const brandProfile = PARENT_BRAND_PROFILES.find((bp) => bp.pattern.test(baseName));

  if (brandProfile && region) {
    const sportsClause =
      region.sportsFocus && /^(seven|7mate|channel\s*9|9gem)$/i.test(baseName)
        ? ` Includes regional sports such as ${region.sportsFocus}.`
        : "";
    return `${brandProfile.positioning} — ${region.marketLabel} edition (${region.timezone}). Features ${region.localFlavor}.${sportsClause}`;
  }

  const exact =
    channelDescriptions[cleanName] ||
    channelDescriptions[baseName] ||
    NORMALIZED_DESC_INDEX.get(normalizeKey(baseName));

  if (exact) {
    if (region && !exact.toLowerCase().includes(region.marketLabel.toLowerCase().split(" ")[0])) {
      return `${region.marketLabel} (${region.timezone}) feed: ${exact}`;
    }
    return exact;
  }

  // Rich dynamic channel description using sourceHub + inferred genre + region
  const category = getChannelCategory(baseName);
  const catDesc = getCategoryMeta(category).description;
  const hubLabel = ctx?.sourceHub ? ` via ${ctx.sourceHub}` : "";
  if (region) {
    return `${cleanName} (${region.marketLabel} • ${region.timezone}${hubLabel}): ${catDesc}`;
  }
  return hubLabel ? `${cleanName}${hubLabel}: ${catDesc}` : catDesc;
}

/**
 * Full enriched metadata for any channel (displayTitle, regional identity,
 * location-aware description, rating, vibe tags, kids-safety).
 */
export function getChannelRichMeta(
  name: string,
  ctx?: ChannelRegionalContext
): ChannelRichMeta {
  const cleanName = String(name || "Live Channel").trim();
  const displayTitle = buildRegionalDisplayTitle(cleanName, ctx);
  const region = detectChannelRegion(cleanName, ctx);
  const category = getChannelCategory(cleanName);
  const catMeta = getCategoryMeta(category);
  const description = getChannelDescription(cleanName, ctx);
  const lower = cleanName.toLowerCase();

  const brandProfile = PARENT_BRAND_PROFILES.find((bp) =>
    bp.pattern.test(cleanName.split(" — ")[0].trim())
  );

  const isRadioFeed =
    lower.includes("radio") ||
    lower.includes("sbs chill") ||
    lower.includes("sbs arabic") ||
    lower.includes("sbs south asian");

  const contentRating = estimateBroadcastRating(cleanName, category);
  const isKidsSafe =
    contentRating === "TV-Y" ||
    contentRating === "TV-G" ||
    contentRating === "TV-PG";
  const shortTagline =
    description.length > 88
      ? `${description.slice(0, 85).trim()}…`
      : description;

  return {
    name: cleanName,
    displayTitle,
    category,
    categoryIcon: catMeta.icon,
    description,
    shortTagline,
    contentRating,
    vibeTags: buildVibeTags(cleanName, category, isRadioFeed, region),
    region,
    networkBrand: brandProfile?.brand,
    isRadioFeed,
    isKidsSafe,
  };
}

/**
 * Formats an optional EPG program slot's episode code cleanly (returns null if missing
 * so callers omit the element instead of rendering empty placeholders).
 */
export function formatEpisodeCode(slot?: ChannelProgramSlot | null): string | null {
  if (!slot) return null;
  const s = typeof slot.seasonNumber === "number" && slot.seasonNumber > 0 ? slot.seasonNumber : null;
  const e = typeof slot.episodeNumber === "number" && slot.episodeNumber > 0 ? slot.episodeNumber : null;
  if (s && e) return `S${s} • E${e}`;
  if (e) return `Ep ${e}`;
  return null;
}

/**
 * Computes progress percentage (0–100) for a live program slot ONLY when both
 * valid startTime and endTime are present. Returns null otherwise so UI omits the bar.
 */
export function computeProgramProgressPct(slot?: ChannelProgramSlot | null): number | null {
  if (!slot?.startTime || !slot?.endTime) return null;
  const start = Date.parse(slot.startTime);
  const end = Date.parse(slot.endTime);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  const now = Date.now();
  if (now < start) return 0;
  if (now >= end) return 100;
  return Math.round(((now - start) / (end - start)) * 100);
}

/**
 * Matches a search query against channel title, regional market, brand, description & tags.
 */
export function matchesChannelSearch(
  channelName: string,
  query: string,
  ctx?: ChannelRegionalContext
): boolean {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  if (channelName.toLowerCase().includes(q)) return true;
  const meta = getChannelRichMeta(channelName, ctx);
  return (
    meta.displayTitle.toLowerCase().includes(q) ||
    meta.description.toLowerCase().includes(q) ||
    meta.category.toLowerCase().includes(q) ||
    (meta.region?.marketLabel.toLowerCase().includes(q) ?? false) ||
    (meta.region?.country.toLowerCase().includes(q) ?? false) ||
    (meta.networkBrand?.toLowerCase().includes(q) ?? false) ||
    meta.vibeTags.some((t) => t.toLowerCase().includes(q))
  );
}