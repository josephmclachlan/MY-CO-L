import type { GSection } from './content'

// The growing, stock and engineering screens. Each page names the stations (deck map codes) that open its screen.
export const FARM: GSection[] = [
  {
    key: 'MISSION',
    title: 'MISSION CONTROL (1.1, 2.1 TO 2.3)',
    group: '2 GROW DECK',
    module: 'MISSION',
    what: 'Every block lot on the farm, today\'s jobs, and the harvest log.',
    blocks: [
      {
        h: 'ITS STATIONS',
        text: ['Four stations open this screen. Each one shows only its own tabs.'],
        items: [
          ["1.1 TODAY'S WORK", 'The TODAY tab, on the BRIDGE.'],
          ['2.1 LOT BOARD', 'The BOARD tab, with BULK ACTIONS, SCAN A LABEL and GUESSES.'],
          ['2.2 NEW BLOCK LOT', 'The NEW BLOCK LOT tab.'],
          ['2.3 LOG HARVEST', 'The LOG HARVEST tab.'],
        ],
      },
      {
        h: 'WORDS TO KNOW',
        items: [
          ['BLOCK', 'One bag of substrate with spawn in it. It grows mushrooms.'],
          ['LOT', 'A batch of blocks knocked (inoculated) on the same day. A lot has a code like B1020: a letter for the species, then the month and day.'],
          ['FLUSH', 'One wave of mushrooms from a block. Most species give one or two.'],
          ['STATUS', 'Where the lot is: incubating, fruiting, or spent.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['BOARD', 'Every active lot with its days, blocks, picks and what to do next.'],
          ['TODAY', 'Jobs for today: lots to move to fruiting, lots to pick, orders short of stock, strains slipping.'],
          ['LOG HARVEST', 'Record a pick.'],
          ['NEW BLOCK LOT', 'Record a new lot right after the knock.'],
          ['BULK ACTIONS', 'Harvest session, inoculate a cart, change many lots, split a lot.'],
          ['SCAN A LABEL', 'Read a QR label with the camera, or type the code.'],
          ['GUESSES', 'Numbers the app guessed (move window, number of flushes) for you to check.'],
        ],
      },
      {
        h: 'LOG A HARVEST',
        steps: [
          'Open LOG HARVEST (2.3).',
          'Pick the lot (or type its code).',
          'Type the weight in kilograms. The grade starts on A: change it to B or SECONDS if needed. Type the flush number (1 for the first pick of a block).',
          'Add your initials.',
          'Press SAVE HARVEST. The pick shows under RECENT PICKS and feeds YIELD RECORDS, the COLD STORE and COST OF GOODS.',
          'Made a mistake? Press UNDO straight away.',
        ],
      },
      {
        h: 'START A NEW LOT',
        steps: [
          'Open NEW BLOCK LOT (2.2) after you have inoculated the blocks.',
          'Pick the species and strain, the knock date and how many blocks.',
          'Press LOG BLOCK LOT. The app makes the code. It starts as incubating.',
        ],
      },
      {
        h: 'GOOD TO KNOW',
        text: ['A lot moves to fruiting by itself when you log its first harvest. If a code is already used on that day the app adds -2.', 'Staff can use all of this screen.'],
      },
    ],
  },
  {
    key: 'YIELD',
    title: 'YIELD RECORDS (2.6)',
    group: '2 GROW DECK',
    module: 'YIELD',
    what: 'How well each lot, strain and room is doing, and strain trials. The screen is called PRODUCTION RECORDS.',
    blocks: [
      {
        h: 'WORDS TO KNOW',
        items: [
          ['BE%', 'Biological efficiency: fresh kilograms picked divided by the dry kilograms of substrate, times 100. A way to compare lots fairly. One 10 lb block holds 4 lb of dry substrate.'],
          ['FLUSH LOG', 'One line per lot and flush.'],
          ['FADING STRAIN', 'A strain whose newest lots yield clearly less than its earlier ones. It may be tired and need replacing from the bank.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['FLUSH LOG', 'BE% for each lot and flush, with the day the first pins appeared.'],
          ['WEEKLY HARVEST', 'Kilos picked per species for each week, with the 4-week average. The same shape as Catawba\'s weekly harvest table.'],
          ['KNOCK CHART', 'Blocks knocked per species for each week and the kilos to expect from them. The same shape as Catawba\'s inoculation chart.'],
          ['FLUSH TEST', 'Every crop starts in test: lots stay open for up to 4 flushes until you mark them spent. This tab shows what each flush gave (kg per block, share of flush 1, days between flushes) and a suggested count. COMMIT 1-4 sets the count for that species; BACK TO TEST undoes it.'],
          ['SCORECARD', 'Results grouped by strain, cook run, room, week or worker. Pick a grouping at the top.'],
          ['STRAIN TRIALS', 'Put two or more strains side by side and see which wins. START TRIAL begins one.'],
          ['GUESSES', 'The rules the app guessed, for you to check.'],
        ],
      },
      { h: 'GOOD TO KNOW', text: ['Only complete lots (spent, or all committed flushes picked; 4 while a crop is in test) count toward averages. Fading needs at least five finished lots of a strain.'] },
    ],
  },
  {
    key: 'RUNS',
    title: 'RUN TRENDS (2.7)',
    group: '2 GROW DECK',
    module: 'RUNS',
    what: 'Every production run on one line: what went in, what the rooms were like, what came out and what it earned. Then any of it over time, compared, and projected.',
    blocks: [
      {
        h: 'WORDS TO KNOW',
        items: [
          ['RUN', 'One block lot: one knock day, one species and strain, one set of blocks. Its cook, mix, rooms, picks and sales are joined up by the lot code.'],
          ['HYDRATION', 'How wet the substrate was, as a share of its wet weight. Water / (dry + water). The block recipe is 60% (4 lb dry + 6 lb water in a 10 lb block).'],
          ['GROWING DONE', 'All flushes picked, spent, or lost. Yield columns count only then.'],
          ['MONEY IN', 'Growing done, and its kilos sold or written off (or 14 days since the last pick). Money columns count only then.'],
          ['LINK', 'Two columns that move together. LIKELY means luck alone would do it less than 1 time in 20. It is never called with fewer than 5 runs, and a link is not proof of cause.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['RUN SHEET', 'Every run, newest first. Pick the columns (INPUTS, CONDITIONS, RESULTS, MONEY) and a species. Tap a run to see all its figures. A figure with * is SO FAR: the run is still going. EXPORT RUN SHEET (CSV) saves every column for a spreadsheet.'],
          ['TRENDS', 'One column over time, or one against another (for example HYDRATION against BE%), a dot per run with the best-fit line and a plain sentence about the link.'],
          ['COMPARE', 'Runs grouped by spawn source, grain mix, strain, cook, month, or a number cut into bands (hydration 58-60, 60-62 ...), with the average result of each group.'],
          ['PROJECT', 'The next 12 weeks of kilos, sales and growing profit, from the lots in the rooms and (switch) the crop plan\'s planned knocks. The table under it says where each species\' figures come from.'],
          ['SUBSTRATE MIX LOG', 'One line per batch of substrate: the day, the steam cook it went into, the dry weight and water, a measured moisture, the squeeze test and the batch number on the sacks. Every lot from that cook gets its hydration.'],
          ['OTHER INPUTS', 'Type the block core temperature at the knock and the grow bag batch number on NEW BLOCK LOT (or later under the lot on the LOT BOARD). Type the grain soak hours, simmer minutes and grain batch number on the grain run in XENOGENETICS. A run with a core over 32 °C at the knock is marked.'],
          ['GUESSES', 'The rules the app guessed, for you to check.'],
        ],
      },
      {
        h: 'WHERE THE NUMBERS COME FROM',
        text: [
          'Nothing new is typed except the mix log. Cook temperature and hold minutes come from STEAM COOKS. The spawn source and grain mix come from the lot and its grain run. Room averages come from LIFE SUPPORT readings between the knock day, the move day and the last pick. Hours without power come from POWER CUTS, yield and BE% from YIELD RECORDS, cost from COST OF GOODS, and sales from every sale that names the lot code.',
          'Put the lot code on every sale and log the move to fruiting: without them a run\'s money or room columns stay blank. A sale that names several lots is split by the kilos each still had on hand.',
          'PROJECT uses Catawba\'s figures for a species until it has 5 finished runs of your own, then your own averages (your rule, 6 Dec 2026). The STANDING ORDERS forecast uses the same rule.',
        ],
      },
    ],
  },
  {
    key: 'CARGO',
    title: 'SUPPLY MANIFEST (4.1)',
    group: '4 CARGO HOLD',
    module: 'CARGO',
    what: 'The supply list: what you have, what is low, what to reorder. The screen is called CARGO.',
    blocks: [
      {
        h: 'HOW STOCK WORKS',
        text: ['There is no typed-in count. What you have is the sum of every move: deliveries add, use subtracts, a count adds or subtracts the difference. That way the history of every item is kept.'],
      },
      {
        h: 'THE LIST',
        items: [
          ['REORDER', 'Items at or under their reorder point, with how many weeks of stock are left. An item with no reorder point and no lead time shows LOW once less than one week of use is left.'],
          ['CATEGORY TABS', 'SUBSTRATE, GRAIN AND SPAWN, CULTURE LAB, CLEANING AND PPE, AIR AND WATER.'],
          ['ADD ITEM', 'Add a new item: name, unit and category (OTHER if none fits). Set its reorder point and lead time afterwards on its own page.'],
          ['STOCK TAKE', 'Count a shelf and save all the new numbers at once.'],
          ['EXPORT BACKUP, IMPORT BACKUP', 'Save or load the whole stock list as a file.'],
          ['RESTORE STARTER LIST', 'Put the starter items back.'],
        ],
      },
      {
        h: 'RECEIVE, USE OR COUNT AN ITEM',
        steps: [
          'Tap the item in the list. Its page opens.',
          'Use the block you need: RECEIVE DELIVERY (quantity, price per unit, supplier and the batch or lot number printed on the sack or box, then BOOK DELIVERY; PRICE ONLY records a price without changing the count), RECORD USE (BOOK USE) or SET COUNT (SAVE COUNT).',
          'The MOVES list shows what you saved, and UNDO reverses it.',
          'Reorder point, lead time, the supplier and a BACKUP SUPPLIER are on the same page under ABOUT THIS ITEM.',
          'The batch number shows beside the delivery in MOVES. If a lot of bags or grain turns out bad, it tells you which delivery it came from.',
        ],
      },
      {
        h: 'GOOD TO KNOW',
        text: [
          'Weekly use comes from the production plan (130 bags a week). The substrate mix (60:40, 55:45 or 50:50) changes how much sawdust and soy hulls it needs. Prices are hidden from staff.',
          'US dollar prices use the exchange rate set in the PRICE BOOK (6.8). The status line shows the rate in use.',
        ],
      },
    ],
  },
  {
    key: 'COLD',
    title: 'COLD STORE (4.2)',
    group: '4 CARGO HOLD',
    module: 'COLD',
    what: 'Fresh mushrooms on hand: picked, minus sold fresh, minus surplus and waste.',
    blocks: [
      {
        h: 'WHAT YOU SEE',
        items: [
          ['ON HAND NOW', 'Fresh kilos still in the cold store, all species together.'],
          ['OLDEST PICK', 'The age of the oldest pick still on hand. It turns amber two days before the shelf life runs out: sell, dry or donate it first. Tap it to change the shelf life.'],
          ['PICKED, SOLD FRESH', 'Kilos picked, and kilos sold fresh, in the last 7 days.'],
          ['STALE, NOT LOGGED', 'Kilos that went past the shelf life in the last 30 days and were never logged as sold or written off. It shows only when there are some. Tap it to log where they went.'],
          ['BY SPECIES', 'A bar for each species on hand, then a table of the last 7 days: picked, sold fresh, written off, on hand, oldest and stale.'],
          ['PICKS STILL ON HAND', 'Each day\'s pick that is not yet sold, oldest first.'],
        ],
      },
      {
        h: 'HOW IT COUNTS',
        text: [
          'Nothing is typed in here. The store is worked out from three logs: LOG HARVEST adds kilos, a fresh sale in NEW SALE takes them off, and SURPLUS + WASTE takes them off too.',
          'A fresh sale takes kilos off the oldest picks of its species that were still fresh on the day of the sale. Surplus or waste also takes the oldest picks first, and can clear picks that went off.',
          'A pick older than the shelf life no longer counts as on hand. If it was never logged as sold or waste, it shows as stale for 30 days.',
          'Dried sales do not count here: drying is logged as surplus.',
        ],
      },
      {
        h: 'GOOD TO KNOW',
        text: ['The shelf life is a GUESS: 7 days for every species. Change it in the PRICE BOOK (6.8).', 'Owner only, because it reads the sales.'],
      },
    ],
  },
  {
    key: 'CALENDAR',
    title: 'FARM CALENDAR (1.4)',
    group: '1 BRIDGE',
    module: 'CALENDAR',
    what: 'Every farm job by day, done and planned: lab transfers, grain and agar cooks, steam cooks, knocks, moves, picks, cleaning, upkeep, water, deliveries, tax and ramp checks.',
    blocks: [
      {
        h: 'WHAT YOU SEE',
        items: [
          ['SHOW', 'This week, 4 weeks or 8 weeks. EARLIER and LATER step back and forward; TODAY comes back.'],
          ['TOPICS', 'Lab, grow, farm, sell, money and plan. Tap one to hide it.'],
          ['A WEEK', 'Its bags (the number the ramp or the schedule plans). Type a number and press SET to change that week everywhere; BACK TO PLAN undoes it.'],
          ['A JOB', '[X] done (from the records), [ ] planned, [!] late. OPEN goes to the screen that does or logs the job.'],
        ],
      },
      {
        h: 'WHERE THE JOBS COME FROM',
        text: [
          'Knocks and steam cooks come from the KNOCK SCHEDULE in the RUN PLANNER (2.5). The lab jobs are worked back from each knock on own spawn. Moves and picks come from the lots, cleaning and upkeep from FACILITY, deliveries from STANDING ORDERS, tax from the TAX CALENDAR and checks from the RAMP PLAN (2.8).',
          'PHONE CALENDAR FILE saves the next 60 days of planned jobs (the topics shown) as a file the phone calendar opens. Each rings at 8 AM.',
        ],
      },
    ],
  },
  {
    key: 'RAMP',
    title: 'RAMP PLAN (2.8)',
    group: '2 GROW DECK',
    module: 'RAMP',
    what: 'The production ramp from 30 bags a week to the full cart: steps, checks, dates, and what each step earns.',
    blocks: [
      {
        h: 'WHAT YOU SEE',
        items: [
          ['STEP NOW, THIS WEEK, NEXT CHECK, FULL CART FROM', 'Where the ramp is today, blocks knocked this week against the plan, the next go/no-go check and the earliest full-cart knock.'],
          ['THE STEPS', 'Each step\'s knocks, bags a week and split, picked and sold kilos, sales a week, and CLEARS A MONTH with every cost counted (the WHAT-IF sum). The line under it says which step pays what home needs (HOUSEHOLD BUDGET).'],
          ['CHECKS', 'Each check\'s day and what it needs: standing orders, rack places and cold room. Go up only if every line passes.'],
          ['WEEK BY WEEK', 'The plan against the records: blocks knocked and kilos picked.'],
        ],
      },
      {
        h: 'CHANGE IT',
        text: [
          'MOVE THE FIRST KNOCK moves every step, check and own-spawn date by the same number of weeks.',
          'The steps themselves, the knock days and single weeks are changed in the RUN PLANNER\'s KNOCK SCHEDULE (2.5). Owner only, because it shows sales and profit.',
        ],
      },
    ],
  },
  {
    key: 'SEQUENCE',
    title: 'RUN PLANNER (2.5)',
    group: '2 GROW DECK',
    module: 'SEQUENCE',
    what: 'The knock schedule, week by week, and the planner for the usual bag run. The screen is called PRODUCTION SEQUENCE.',
    blocks: [
      {
        h: 'KNOCK SCHEDULE',
        text: [
          'The top of the screen is the farm schedule, the one place knocks and steam cooks are planned. Every device shares it, and the FARM CALENDAR (1.4), TODAY\'S WORK, the reminders, the spawn planner, supplies and costs all read it.',
          'The RAMP PLAN (2.8) sets each week. To change one week, type its bags in SET THIS WEEK and press SET (0 = no knock, no steam and no spawn work that week). BACK TO PLAN undoes it. The same number can be set on the calendar and in Daily.',
          'ADD KNOCK puts an extra knock on any day, as many as you want: its own steam cook or cooked with another run, the week\'s mix or one spawn, and a note. CHANGE on an extra knock edits or removes it.',
          'SCHEDULE RULES set the long-term pattern: the KNOCK DAYS (pick two to knock twice a week; the week\'s bags are shared between them), how many days before the knock the STEAM COOK runs, and how many days before a step the RAMP CHECK falls. With two knock days, SKIP drops one day for one week.',
          'RAMP STEPS: bags a week, knocks before the next step and the split for each step. ADD A STEP or CHANGE one; BACK TO THE GUIDE restores the 7 Dec 2026 guide.',
        ],
      },
      {
        h: 'WHAT IT DOES',
        text: ['The SPAWN SPLIT CALCULATOR: you set the cart load and the blocks of each species. It works out the spawn to order from each supplier, the cost, the cart levels (6 levels of 25) and the expected harvest and sales. It also shows what stock the run uses.'],
      },
      {
        h: 'MAKE A PLAN',
        steps: [
          'Type the CART LOAD in blocks, or tap a preset: 30, 60, 130 STANDARD, 132 or 150 FULL CART. Every species keeps its share.',
          'Change any species with - and + (one bag at a time) or type its blocks. The load follows.',
          'ADD SPECIES puts another species or supplier in. REMOVE takes one out. SOURCE changes the supplier.',
          'WHOLE BAGS ONLY keeps each species a whole number of 500 g bags, so no spawn is left over. BLOCKS PER 500 G BAG is 3 (about 167 g a block); change it if you spawn heavier or lighter.',
          'SPAWN ORDER BY SUPPLIER lists the bags or kg and the cost for each supplier. FungusLab prices add 13% IVA; shipping is extra.',
          'Press SAVE AS WEEKLY PLAN to make every screen use the split, or SAVE FOR THIS KNOCK for one week only. DECIDED 130 SPLIT puts back 26 white, 26 grey, 46 lion\'s mane, 16 golden, 16 pink.',
          'Press INITIATE PRODUCTION SEQUENCE to run the animation of the plan (optional).',
          'Press COMMIT RUN TO CARGO to book the stock out of the SUPPLY MANIFEST (4.1). The manifest lists the run and can undo it. If it has no counts yet the stock will show as negative: count it first with STOCK TAKE.',
        ],
      },
      {
        h: 'WILL THE BLOCKS FIT?',
        text: [
          'ROOM SPACE compares the blocks in incubation and fruiting with the block spaces on your racks. IN IT NOW counts the live blocks today. THIS PLAN EVERY WEEK is the fullest the room gets once this run is knocked week after week.',
          'Press CHANGE ROOM SPACES and type how many blocks your racks hold in each room. Fruiting starts at 650, the textbook figure for a 40 foot container. Incubation starts empty, so it has no check until you count your racks. NEW BLOCK LOT (2.2) also warns when a lot would not fit in incubation.',
        ],
      },
    ],
  },
  {
    key: 'FACILITY',
    title: 'FACILITY LOGS (7.2, 7.5 TO 7.9)',
    group: '7 ENGINEERING',
    module: 'FACILITY',
    what: 'Power cuts, water tests, upkeep, cleaning, checklists and reminders.',
    blocks: [
      {
        h: 'ITS STATIONS',
        text: ['Six stations on ENGINEERING open this screen. Each one shows only its own tabs.'],
        items: [
          ['7.2 POWER CUTS', 'The POWER CUTS tab.'],
          ['7.5 WATER', 'The WATER tab.'],
          ['7.6 UPKEEP', 'The MAINTENANCE and CLEANING tabs.'],
          ['7.7 CHECKLISTS', 'The CHECKLISTS tab.'],
          ['7.8 REMINDERS', 'The STATUS, REMINDERS and GUESSES tabs.'],
          ['7.9 SAFETY', 'The INCIDENTS, PESTS and EMERGENCY tabs.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['STATUS', 'A summary: is the power on, when was water last tested, what is due.'],
          ['POWER CUTS', 'The log of cuts. See below.'],
          ['WATER', 'Water test results against their limits.'],
          ['CHECKLISTS', 'Daily or weekly checklists to sign off.'],
          ['MAINTENANCE', 'The upkeep jobs with their intervals and what is overdue.'],
          ['CLEANING', 'The cleaning log with targets per room.'],
          ['INCIDENTS', 'The log of injuries, near misses, equipment failures, food safety problems and theft. Each one stays open until its cause is fixed.'],
          ['PESTS', 'Sticky trap counts, sightings and damage, room by room. It shows each room\'s newest count beside the one before, so you can see a rise.'],
          ['EMERGENCY', 'The emergency sheet: who to call, the facts about the farm that matter in a crisis, and what to do in a power cut, a cooling failure, a flood or an injury.'],
          ['REMINDERS', 'Everything due now or soon. You can snooze or download a phone calendar file.'],
        ],
      },
      {
        h: 'WHEN THE POWER GOES OUT',
        steps: [
          'The moment the grid fails press POWER WENT OUT NOW. Press it on POWER GRID (7.1) too: both do the same.',
          'If you start the generator press GENERATOR STARTED NOW. Press GENERATOR STOPPED NOW when it stops. (Before a cut the screen offers GENERATOR TEST STARTED NOW instead, to log a test run.)',
          'When the grid comes back press POWER IS BACK NOW.',
          'Add fuel used, what was affected, and any losses.',
          'If you forgot to press the button, use LOG A PAST CUT and type the start and end times.',
          'The log counts hours with no grid, hours on the generator and hours fully dark for each month.',
        ],
      },
      {
        h: 'LOG AN INCIDENT OR A NEAR MISS',
        steps: ['Open SAFETY (7.9). It opens on INCIDENTS.', 'Pick the kind, the day and the room.', 'Write what happened, what you did, and what changes so it does not happen again.', 'Press SAVE. When the cause is fixed press MARK FIXED TODAY.'],
        text: ['Log a near miss even when nobody was hurt. An incident still open after 7 days shows in REMINDERS.'],
      },
      {
        h: 'LOG A STICKY TRAP COUNT',
        steps: ['Open SAFETY (7.9) and pick PESTS.', 'Pick what it was and STICKY TRAP COUNT.', 'Pick the day and the room.', 'Type how many were on all the traps together, and how many traps you counted.', 'Write what you did about it and press SAVE.'],
        text: ['Count on the same day each week, then change the traps. A count that rises by more than a quarter shows in REMINDERS. So do traps that have not been counted for 7 days. For a rat, a chewed sack or bugs in a grain sack, pick SEEN or DAMAGE FOUND instead.'],
      },
      {
        h: 'FILL IN THE EMERGENCY SHEET',
        steps: ['Open SAFETY (7.9) and pick EMERGENCY.', 'Type a name and a phone number on each line under WHO TO CALL.', 'Fill in THE FARM: fuel on hand, who holds a key, where the backup cultures are, what to save first.', 'Press COPY THE SHEET TO PRINT, paste it into a note, print it and post it in the lab and by the generator.'],
      },
      {
        h: 'GOOD TO KNOW',
        text: ['All times use the farm clock (Costa Rica, UTC-6), the same clock shown in the status line.', 'A cut over 30 days cannot be closed with the button: use EDIT.', 'Limits and intervals are GUESSES until you check them. See the GUESSES tab.'],
      },
    ],
  },
  {
    key: 'SPECIMEN',
    title: 'SPECIES FILES (3.5)',
    group: '3 XENOLAB',
    module: 'SPECIMEN',
    what: 'One file per species: how to grow it, with a turning wireframe model. The screen is called SPECIMEN FILES.',
    blocks: [
      {
        h: 'HOW TO USE IT',
        steps: [
          'Tap a species in the list (on a phone use the strip at the top).',
          'Watch the model grow from the cut to picking, one stage at a time. PAUSE stops it and PLAY starts it again. The stage keys under it jump to a stage, and the growth bar scrubs through it.',
          'Tap a label on the model to light up that part and read about it under the model. LABELS hides them.',
          'Read the tabs: OVERVIEW, CULTIVATION, TIMELINE, CLIMATE, YIELD, HAZARDS, NOTES, SOURCES.',
          'Tap WHY? beside a number to see where it came from.',
          'On OVERVIEW the file shows the strains you hold and the contaminants to watch, each tappable.',
        ],
      },
      { h: 'GOOD TO KNOW', text: ['The model turns slowly on purpose. Drag it sideways to turn it. The ▲ and ▼ keys under it tilt the view, from just under the caps to straight overhead (with a mouse you can also drag up and down). On a phone, swiping up or down over the model scrolls the page as usual. Double-tap the model to go back to the usual angle. TUNE > WIREFRAMES makes the models brighter or dimmer. A dashed label line means that part is on the far side. With reduced motion on, it stays still on the picking picture until you press PLAY. Numbers marked as context come from other conditions than your farm. Where sources differ the standard figure is given first.'] },
    ],
  },
  {
    key: 'XENO',
    title: 'XENOGENETICS (3.1 TO 3.4)',
    group: '3 XENOLAB',
    module: 'XENO',
    what: 'Strains, cultures, the culture bank, lineage, the planner and labels.',
    blocks: [
      {
        h: 'ITS STATIONS',
        text: ['Four stations on XENOLAB open this screen. Each one shows only its own tabs.'],
        items: [
          ['3.1 STRAIN REGISTRY', 'The STRAINS and LINEAGE tabs.'],
          ['3.2 CULTURE BANK', 'The BANK tab.'],
          ['3.3 CULTURE STOCK', 'The STOCK and LABELS tabs.'],
          ['3.4 SPAWN PLANNER', 'The PLANNER tab.'],
        ],
      },
      {
        h: 'WORDS TO KNOW',
        items: [
          ['MASTER (P0)', 'The stored original. It arrived as a slant, a water tube or a plate.'],
          ['P-LEVEL', 'How many steps from the master. A plate made from the master is P1. A plate made from that plate is P2. Slants and tubes carry the level of what they were made from.'],
          ['G1, G2', 'Grain spawn generations: G1 (master grain) is made from a culture, G2 from G1. G2 goes into blocks.'],
          ['SLANT, WATER TUBE', 'The two ways cultures are stored long term here. There is no freezer.'],
          ['STRAIN CODE', 'Two letters for the species and a number: BO-01 blue oyster, LM-01 lion\'s mane.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['STRAINS', 'Every strain you hold. REGISTER adds one.'],
          ['BANK', 'The culture bank: slants and water tubes, due dates, viability checks, T/E tests. FRIDAY CULTURE CHECK lists any strain missing a fresh plate (under 30 days), a slant, a water tube or backup spawn under 6 weeks old.'],
          ['STOCK', 'Cultures and grain runs in stock.'],
          ['LINEAGE', 'A strain\'s family tree. Tap a node to log the next step.'],
          ['PLANNER', 'Works back from the weekly bag run to how many G2, G1 and masters you need.'],
          ['LABELS', 'QR labels to print and stick on dishes, bags and tubes.'],
        ],
      },
      {
        h: 'ADD A STRAIN',
        steps: ['Open STRAINS.', 'Pick the species, type the strain code, name and source.', 'Say what it arrived as (the master is P0).', 'Press REGISTER.'],
      },
      {
        h: 'BANK RULES THE APP FOLLOWS',
        text: ['Only bank from a P1 or later plate, never from the P0 master. Slants are replaced after about six months and water tubes are checked on the same schedule. A tube over two years old is suspect until a test passes. Dates and warnings show on the BANK tab.'],
      },
    ],
  },
  {
    key: 'HAZARD',
    title: 'HAZARD INDEX (3.6)',
    group: '3 XENOLAB',
    module: 'HAZARD',
    what: 'Contaminants, pests and faults: how to spot, cause, treat and prevent.',
    blocks: [
      {
        h: 'FIND ONE',
        steps: [
          'Browse the list at the left, or filter by kind (MOULD, BACTERIA, and so on) or by where you saw it (PLATE, GRAIN SPAWN, COOK + COOL-DOWN).',
          'Or type a name at the > prompt (try BLOTCH).',
          'Or press DIAGNOSE and describe the colour, smell and place. It lists the likely matches.',
        ],
      },
      {
        h: 'ONE ENTRY',
        items: [
          ['SPOT', 'How to recognise it.'],
          ['LOOK-ALIKES', 'What it is often mistaken for.'],
          ['CAUSE', 'What causes it.'],
          ['TREAT', 'What to do.'],
          ['PREVENT', 'How to stop it.'],
          ['SPECIES', 'The species it affects.'],
          ['LOSSES', 'Losses you logged against it.'],
          ['SOURCES', 'Where the text came from.'],
        ],
      },
      { h: 'GOOD TO KNOW', text: ['Some library text is only in the owner\'s private copy of the app, not in the public one. The screen still works without it.'] },
    ],
  },
  {
    key: 'PROPULSION',
    title: 'STEAM COOKS (2.4)',
    group: '2 GROW DECK',
    module: 'PROPULSION',
    what: 'The steam and sterilization log with temperature curves and a verdict. The screen is called PROPULSION.',
    blocks: [
      {
        h: 'LOG A RUN',
        steps: [
          'Press a start button: STEAM BOX RUN, 75X RUN, MEGACHEF RUN or OTHER RUN.',
          'Pick the date and what was cooked, and how many bags.',
          'Add temperature readings as you go (QUICK-ADD on a phone), or paste the file from a data logger.',
          'Open CURVE to see the temperature against the targets and the verdict (pass, warn or fail).',
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['RUN', 'Start a run, or pick one from the list.'],
          ['CURVE', 'The temperature curve, time at temperature and the verdict.'],
          ['READINGS', 'The readings table and a form to add more.'],
          ['SHEET', 'A log sheet to print and fill in on paper.'],
          ['TARGETS', 'The targets and where they came from.'],
        ],
      },
      { h: 'GOOD TO KNOW', text: ['Targets marked GUESS - REVIEW are the app\'s guesses. Check them against your own procedure.', 'CURVE, READINGS and SHEET show one run. With no run picked they say so and offer the latest run.'] },
    ],
  },
  {
    key: 'VITALS',
    title: 'POWER GRID (7.1)',
    group: '7 ENGINEERING',
    module: 'VITALS',
    what: 'The power board: breakers against what the supply can carry. The screen is called VITALS.',
    blocks: [
      {
        h: 'HOW TO USE IT',
        steps: [
          'Choose the source: ICE UTILITY (the grid) or GENERATOR. Both feed the same box; tapping ICE GRID or GENERATOR above the box does the same.',
          'Choose the steam heater: A (two 4,500 W elements) or B (one 6,500 W element).',
          'Tap a breaker to flip it on or off. Or type its slot number at the prompt (7, 21-23).',
          'Watch the budget bar. It turns to warning colour as you near the limit.',
          'Use a PRESET for a quick set: BASELINE, EVERYTHING ON, ALL OFF and others.',
        ],
      },
      {
        h: 'THE SECTIONS',
        items: [
          ['BUDGET', 'Amps on each leg against the 155 A feeder, or on generator the watts and the 50 A each leg gets through the one cord.'],
          ['GENERATOR', 'The DuroMax XP17500HX: running and starting watts on propane and on gasoline. Pick the fuel.'],
          ['POWER CUTS', 'Buttons for a cut in progress. Same as POWER CUTS (7.2).'],
          ['RULES', 'Things the board checks, like linked breakers.'],
          ['PRESETS', 'One-tap sets of breakers.'],
          ['BREAKER BOX', 'The one box behind incubation, drawn as it is: odd slots left, even right, L1 and L2 down the middle. The grid and the generator both feed it.'],
          ['DETAIL', 'The breaker you picked: its load and room.'],
        ],
      },
      { h: 'GOOD TO KNOW', text: ['This board is a planning tool. Flipping a breaker here does not switch real power. Some room placements are guesses until confirmed.'] },
    ],
  },
  {
    key: 'DECK',
    title: 'DECK PLAN (7.3)',
    group: '7 ENGINEERING',
    module: 'DECK',
    what: 'The floor plan with the rooms, their equipment and set points.',
    blocks: [
      {
        h: 'HOW TO USE IT',
        steps: ['Tap a room on the plan, or in the list.', 'Under the plan you see that room\'s SET POINTS, EQUIPMENT, CIRCUITS, CARTS AND LOTS, INVENTORY and MOVES IN AND OUT.', 'OPEN VITALS or OPEN CARGO jump to the power board or the stock list.'],
      },
      {
        h: 'MOVE A CART, A LOT OR STOCK',
        steps: [
          'Carts (and lots on no cart) are drawn as small labels in their rooms. Drag one onto another room. Or tap it, then tap the room it goes to.',
          'For stock, press MOVE beside the item in the room\'s INVENTORY, pick the room, and type how much. Tick ALL OF IT to move everything and keep it in the new room from now on.',
          'Check the MOVE box under the plan: what, from, to, and any warning (a room over its spaces, a lot that starts fruiting). Press CONFIRM MOVE.',
          'UNDO reverses the whole move in one step.',
        ],
      },
      {
        h: 'WHAT FOLLOWS A MOVE',
        text: [
          'A lot still incubating that goes into FRUITING starts fruiting that day: MISSION CONTROL shows its move as done and its harvest dates carry on. A fruiting lot taken out of the fruiting room keeps its stage.',
          'Stock that moves keeps its count, weekly use and cost. Only where it sits changes. CARGO shows where each item sits. Deliveries, uses and counts land in the item\'s own room (HOME ROOM in CARGO); a use first comes out of that room, then from other rooms if it runs short.',
          'Every move is written in the move log: each room lists what came in and went out, and TRACE shows every room a lot has been in. Moves made in MISSION CONTROL, by a first pick or by pins are written there too.',
          'Cart labels are symbols, not to scale: the real cart size is not in your files.',
        ],
      },
      { h: 'GOOD TO KNOW', text: ['Each room also shows its live climate and any alarm (from LIFE SUPPORT, 7.4). The plan is drawn from the real floor plan. Room names and some equipment placements are guesses until confirmed.'] },
    ],
  },
  {
    key: 'ATMOS',
    title: 'LIFE SUPPORT (7.4)',
    group: '7 ENGINEERING',
    module: 'ATMOS',
    what: 'Room temperature, humidity and CO2: readings, graphs and alarms. The screen is called ATMOSPHERICS.',
    blocks: [
      {
        h: 'THE TABS',
        items: [
          ['NOW', 'A card for each room with its latest reading. Tap a card for its graph.'],
          ['GRAPHS', 'Graphs over the last day, week or month with the allowed band shaded.'],
          ['ALARMS', 'Alarms raised, with a message you can copy for WhatsApp.'],
          ['LOG READING', 'Type in a reading from a hand meter.'],
          ['IMPORT CSV', 'Bring in a file exported from a Govee app.'],
          ['AC UNITS', 'Log what each air conditioner is doing, and any error code.'],
          ['SET POINTS', 'The limits for each room. Tap EDIT on a room to change them.'],
          ['SENSORS', 'The list of sensors.'],
          ['FEEDS', 'What was found out about reading Govee and Lennox automatically.'],
          ['MOCK TEST', 'Made-up readings to see how alarms and graphs behave.'],
        ],
      },
      {
        h: 'LOG A HAND READING',
        steps: ['Open LOG READING.', 'Pick the room: check which one is highlighted, because one is already chosen for you (FRUITING).', 'Type temperature, humidity or CO2 (you may leave some blank). The band for the room is shown beside the box.', 'Press SAVE READING.'],
      },
      {
        h: 'GOOD TO KNOW',
        text: [
          'Full automatic sensor hookup waits until the farm is built and a bridge computer is set up. For now readings come from you, a CSV file or the mock test.',
          'A graph line breaks only where readings stop for much longer than usual. A reading with none near it shows as a dot, so hand readings always show.',
          'The alarm limits and delays are GUESSES until you confirm them.',
        ],
      },
    ],
  },
]
