import type { GSection } from './content'

// Money screens (owner only), the bridge tools and the mainframe screens. Each page names the stations that open its screen.
export const MONEY: GSection[] = [
  {
    key: 'LEDGER',
    title: 'LEDGER (6.5 TO 6.8)',
    group: '6 BURSAR',
    module: 'LEDGER',
    what: 'What a block costs, with electricity bills, hours and every price in one place.',
    blocks: [
      {
        h: 'ITS STATIONS',
        text: ['Four stations on BURSAR open this screen. Each one opens its own page of it.'],
        items: [
          ['6.5 COST OF GOODS', 'The OVERVIEW + PLAN WEEK page: what one block and one kilogram cost, split into parts, and the cost of the planned week. The BLOCK COST SHEET lists every line in one block, and its AFTER LOSSES row shows the cost of each kilo you really sell once lost blocks and unsold mushrooms are taken off.'],
          ['6.6 POWER BILLS', 'The ICE BILLS page. Type in each electricity bill. The app checks the bill against the ICE tariff.'],
          ['6.7 LABOUR', 'The LABOUR + TASK HOURS page. Log hours against a standard task (MIX + BAG, STEAM RUN, KNOCK, HARVEST, PACK and so on). Pick the task and who, then START TIMER and STOP + SAVE when done, or type the hours. HOURS PER TASK shows hours each week, share of all hours, and a rate where there is an output: blocks an hour for knocking, kg an hour for picking and packing. Labour is off in costs by default; the hours are for tracking.'],
          ['6.8 PRICE BOOK', 'Every price and cost the app uses: sale price per kg, electricity tariff, labour rate, wear, the shelf life of fresh mushrooms and the exchange rate. Blank means the built-in number.'],
        ],
      },
      {
        h: 'THE EXCHANGE RATE',
        text: [
          'There is one exchange rate for the whole app, set in the PRICE BOOK. When online the app fetches the day\'s market rate. A rate you type for a day wins over the fetched one: use it for the rate your bank gave.',
          'Every money record keeps the rate of its own day, so old figures never change when the rate does.',
          'The app looks for a new rate when it opens, every hour while open, and as soon as the connection comes back. Each rate shows its date. LIVE = fetched in the last 3 days, TYPED = a rate you typed, OLD = more than 3 days old, BUILT-IN = nothing fetched yet, so the app uses ₡446 (the rate on 1 Jan 2027). OLD and BUILT-IN show a warning on MONEY, the PRICE BOOK and SYSTEM STATUS.',
        ],
      },
      {
        h: 'TYPE AN ELECTRICITY BILL',
        steps: ['Open POWER BILLS (6.6).', 'Type the month, kWh used, billed kW (demand) and the total in colones.', 'Press SAVE BILL. Room energy in the cost uses real bills for the months you typed.'],
      },
      { h: 'GOOD TO KNOW', text: ['Money is stored in colones only. US dollars are worked out at the rate saved for each record\'s own day.', 'Owner only.'] },
    ],
  },
  {
    key: 'TRADE',
    title: 'TRADE (5.1 TO 5.3, 5.9)',
    group: '5 TRADE DOCK',
    module: 'TRADE',
    what: 'Record sales and see totals and margin.',
    blocks: [
      {
        h: 'ITS STATIONS',
        items: [
          ['5.1 NEW SALE', 'The NEW SALE tab.'],
          ['5.2 SALES LOG', 'The SALES LOG, TOTALS + MARGIN and GUESSES tabs.'],
          ['5.3 BUYER LIST', 'The BUYER LIST tab (BUYERS).'],
          ['5.9 MARKET DAYS', 'The MARKET DAYS tab.'],
        ],
      },
      {
        h: 'RECORD A SALE',
        steps: [
          'Open NEW SALE (5.1).',
          'Pick or type the BUYER, the channel (MARKET, RESTAURANT, SHOP, DIRECT, DELIVERY, OTHER), the species and FRESH or DRIED. Turkey tail is sold dried, so picking it switches to DRIED.',
          'Type the weight in KG and the grade. The price per kg box may be empty and show BUILT-IN with a price: leave it for that price, or type your own if this sale differs. Set the built-in prices in PRICE BOOK.',
          'Check the IVA line. A restaurant or shop is set to PRICE + IVA: at 13,000 a kilo the buyer pays 14,690 and you keep 13,000. The market and private buyers are set to IVA INSIDE THE PRICE: one final price. The line shows what the buyer pays, the IVA for Hacienda and what you keep.',
          'Optionally type the e-invoice number and the lot codes (B1020 L1022). Lot codes are what lets TRACE find who got a lot.',
          'Choose PAID ON DELIVERY or NOT PAID YET.',
          'Press SAVE SALE. UNDO reverses it.',
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['NEW SALE', 'The form above.'],
          ['TOTALS + MARGIN', 'Sales by species and channel and the margin against cost.'],
          ['BUYER LIST', 'One row per buyer or prospect: contact, delivery day, stage, last sale, kilos a week and share of sales. Tap a name to open it. Below it, ALL SALES BY BUYER totals every name in the sales log.'],
          ['MARKET DAYS', 'One line per market: hours, kilos taken and brought back, and the stall fee. It shows what the market paid for each hour of the day.'],
          ['SALES LOG', 'Every sale, newest first.'],
          ['GUESSES', 'Things the app guessed.'],
        ],
      },
      {
        h: 'ADD A BUYER OR A PROSPECT',
        steps: ['Open BUYER LIST (5.3).', 'Type the name, pick the type and the stage (PROSPECT, BUYING, PAUSED or LOST), and press ADD TO THE LIST.', 'Tap the name to type the person to ask for, the phone, the delivery day and what they want. Each box saves when you leave it.', 'A name typed on a sale that is not on the list yet shows ADD TO LIST.'],
      },
      {
        h: 'LOG A SAMPLE, A VISIT OR A COMPLAINT',
        steps: ['Open the buyer on BUYER LIST (5.3).', 'Under LOG A CONTACT pick what happened.', 'For a sample, type the species and the fresh kilos. The kilos also go in the WASTE LOG as samples, so the COLD STORE stays right.', 'Pick a FOLLOW UP ON day if there is a next step.', 'Press SAVE CONTACT.'],
        text: ['A follow-up shows at the top of the list and in REMINDERS on its day. Press DONE when you have made the call. For a complaint, write what was wrong and what you did, then use TRACE + RECALL (5.8) to see who else got that lot.'],
      },
      {
        h: 'LOG A MARKET DAY',
        steps: ['Log the day\'s sales first in NEW SALE (5.1) with the channel MARKET.', 'Open MARKET DAYS (5.9).', 'Type the hours for the whole day, the kilos taken, the kilos brought back and the stall fee.', 'Press SAVE MARKET DAY.'],
        text: ['The table shows colones for each hour and the share that came home unsold. Count loading, driving, setting up and packing down in the hours.'],
      },
      { h: 'IVA IN THE NUMBERS', text: ['The amount on a sale is always the total the buyer pays. Totals, trends, margins and PROFIT AND LOSS count what you keep, with the IVA left out. MONEY OWED, receipts and CASH FLOW show the whole amount. TAX CALENDAR (6.10) shows the IVA you are holding for Hacienda.'] },
      { h: 'GOOD TO KNOW', text: ['Every buyer pays cash on delivery. A sale marked NOT PAID YET goes onto MONEY OWED (5.6) and puts that buyer on hold: the app warns you on the next sale and on the pick list, it does not block.'] },
    ],
  },
  {
    key: 'ORDERS',
    title: 'STANDING ORDERS (5.4, 5.5)',
    group: '5 TRADE DOCK',
    module: 'ORDERS',
    what: 'Regular weekly orders, the harvest forecast, the pick list and the WhatsApp price list.',
    blocks: [
      {
        h: 'ITS STATIONS',
        items: [
          ['5.4 STANDING ORDERS', 'The STANDING ORDERS, HARVEST FORECAST, PICK + PACK LIST and GUESSES tabs.'],
          ['5.5 PRICE LIST', 'The PRICE LIST (WHATSAPP) tab.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['STANDING ORDERS', 'Each buyer\'s regular order: kg a week, price, delivery day. A buyer who would take more than the cap of the crop (30%) is flagged.'],
          ['HARVEST FORECAST', 'What each lot should give and when, week by week, against the orders.'],
          ['PICK + PACK LIST', 'For a delivery day: what to pick and pack for each buyer, and whether there is enough. A restaurant, hotel or shop pays the order price plus IVA, and the last figure on its line is the cash to collect. COPY PICK SHEET copies it as text.'],
          ['PRICE LIST (WHATSAPP)', 'What is available this week and at what price, as a message. Each price also shows with the IVA on top. OPEN WHATSAPP sends it from your phone.'],
          ['GUESSES', 'The rules the app guessed: the buyer cap, pick days, default delivery day.'],
        ],
      },
      {
        h: 'ADD A STANDING ORDER',
        steps: ['Open STANDING ORDERS.', 'Type the buyer, the species, KG per week and the price in colones per kg.', 'Choose the delivery days and the date it starts (a Monday).', 'Tick the confirmed box once the buyer has agreed.', 'Press SAVE STANDING ORDER.'],
      },
      { h: 'GOOD TO KNOW', text: ['Changing kilograms, price or day starts a new version on a Monday and keeps the old one for the history. Delivering a line on the pick list makes a paid sale in the SALES LOG.'] },
    ],
  },
  {
    key: 'MONEY',
    title: 'MONEY (4.3, 5.6 TO 5.8, 6.1 TO 6.4, 6.9 TO 6.12)',
    group: '6 BURSAR',
    module: 'MONEY',
    what: 'Who owes you, receipts, spending, profit and loss, cash flow, what-ifs, the household budget, the tax calendar, the replacement fund and the trip log.',
    blocks: [
      {
        h: 'ITS STATIONS',
        text: ['This screen is split over three decks. Each station shows only its own tabs. Typing MONEY opens the BURSAR deck.'],
        items: [
          ['4.3 SURPLUS + WASTE', 'The WASTE LOG tab, on CARGO HOLD.'],
          ['5.6 MONEY OWED', 'The MONEY OWED and RECEIPTS tabs, on TRADE DOCK.'],
          ['5.7 SALES TRENDS', 'The SALES TRENDS tab.'],
          ['5.8 TRACE + RECALL', 'The TRACE + RECALL tab.'],
          ['6.1 PROFIT + LOSS', 'The PROFIT AND LOSS and GUESSES tabs, on BURSAR.'],
          ['6.2 CASH FLOW', 'The 12-MONTH CASH FLOW and SPENDING + CASH IN tabs.'],
          ['6.3 BUDGET', 'The BUDGET tab.'],
          ['6.4 WHAT-IF', 'The WHAT-IF PLANNER tab.'],
          ['6.9 HOUSEHOLD BUDGET', 'The HOUSEHOLD BUDGET tab.'],
          ['6.10 TAX CALENDAR', 'The TAX CALENDAR tab.'],
          ['6.11 REPLACEMENT FUND', 'The REPLACEMENT FUND tab.'],
          ['6.12 TRIP LOG', 'The TRIP LOG (KM) tab.'],
          ['6.13 PAYMENT SOURCES', 'The PAYMENT SOURCES tab.'],
          ['6.14 MARGINS', 'The MARGINS tab.'],
        ],
      },
      {
        h: 'THE TABS',
        items: [
          ['MONEY OWED', 'Every unpaid sale by buyer and age. Mark one paid or written off.'],
          ['RECEIPTS', 'A numbered receipt for a sale, to copy and send.'],
          ['SPENDING + CASH IN', 'Money out, and money in that is not a sale (loans, workshops). Money you take out for the house goes here as OWNER\'S PAY: it lowers cash but is not a cost of the farm.'],
          ['PROFIT AND LOSS', 'Income minus costs by month, in colones and US dollars, with a chart of profit for the last 12 months. Tap a month in the chart to open it.'],
          ['12-MONTH CASH FLOW', 'Planned and real cash in and out for twelve months. The chart shows money in (solid) and out (hatched) each month, cash at the month end as a line, and your cash floor as a shaded band.'],
          ['BUDGET', 'The monthly lines you plan. PUT THESE IN ALL 12 MONTHS copies one month across.'],
          ['SALES TRENDS', 'Which species and buyers are rising or falling.'],
          ['WASTE LOG', 'Mushrooms dried, donated, composted or thrown out, and free SAMPLES given to win a buyer. Samples are counted on their own, not against the waste line.'],
          ['TRACE + RECALL', 'Type a lot to see its whole chain and every buyer who got it. Type a supplier batch number (from a sack of pellets or grain, or a box of bags) to see every lot it went into and every buyer.'],
          ['WHAT-IF PLANNER', 'Change bags, price, blocks lost or costs and see profit and the break-even point. The EVERY COST COUNTED box shows what each bag leaves after its supplies and power, and the fixed costs a month (the part of the ICE bill that stays, the REPLACEMENT FUND and farm overheads). The INCOME GOAL box works back from what you want in hand to bags a week, with all of those counted.'],
          ['HOUSEHOLD BUDGET', 'What your household needs each month, in three scenarios side by side. The app adds your CCSS and income tax and shows the bags a week, kilos to sell and steam carts for each one.'],
          ['TAX CALENDAR', 'Every return due to Hacienda and every permit or renewal you add, with the due day. Tap a line to see what to have ready, what filing late costs, and to mark it filed. A return is due even when there is nothing to pay. The IVA box shows the IVA charged on sales, the IVA paid on purchases and what to set aside for the four-month return.'],
          ['REPLACEMENT FUND', 'Your equipment, what each item costs to replace and how long it lasts. The costs start from your build and lab-order sheets (US$ at ₡446, the rate on 1 Jan 2027); type over any of them. It shows what to set aside each month and for each block. WHAT-IF and HOUSEHOLD BUDGET count it as a fixed cost a month.'],
          ['TRIP LOG (KM)', 'Kilometres driven for the farm. It shows what delivery costs for each kilo sold.'],
          ['PAYMENT SOURCES', 'Money in by how buyers paid: cash, SINPE, card or transfer. Each month as a bar split by method, and a VARIANCE table of this month against the average month before. The SALES PAID BY bar on this tab, PROFIT AND LOSS, 12-MONTH CASH FLOW, SALES TRENDS and RECEIPTS shows only the methods you pick (costs stay whole). Taxes always count every sale.'],
          ['MARGINS', 'Every cost of a bag gathered in one table: each supply line, the ICE bill (the part that grows with bags and the part that stays), the REPLACEMENT FUND and farm overheads, per bag and per kilo sold. Then the margin of each species and each kind of buyer (last 90 days, IVA taken out), and WHAT MOVES THE MARGIN MOST: one change at a time, largest first. Type a change at the top (bags, price, % sold, % lost, yield, supply prices) to test it. Nothing is saved.'],
          ['GUESSES', 'The figures the app guessed (age bands, how much power grows with bags, and so on) for you to check.'],
        ],
      },
      {
        h: 'MARK A SALE PAID',
        steps: ['Open MONEY OWED (5.6).', 'Tap the buyer\'s unpaid sale.', 'Type the day the cash came in and press the save button. The buyer comes off hold when nothing else is owed.'],
      },
      {
        h: 'PLAN THE BAGS A WEEK YOU NEED',
        steps: ['Open HOUSEHOLD BUDGET (6.9).', 'Type what each line costs in each scenario. A cell saves when you leave it.', 'Mark a line FARM if the farm already pays it, so it is not counted twice.', 'Type your CCSS percentage and the farm overheads.', 'Read BAGS A WEEK at the bottom for each scenario.'],
      },
      {
        h: 'MARK A TAX RETURN FILED',
        steps: ['Open TAX CALENDAR (6.10).', 'Tap the return.', 'Type the day you filed, what you paid and the receipt number.', 'Press MARK FILED. The payment is also logged in SPENDING unless you untick the box.'],
        text: ['Anything overdue or due within 21 days shows in REMINDERS (1.2) and on the BURSAR deck. The calendar is a reminder, not tax advice. Lines with a guess mark are for your accountant to confirm.'],
      },
      {
        h: 'ADD A PERMIT OR RENEWAL DATE',
        steps: ['Open TAX CALENDAR (6.10).', 'Under YOUR OWN DATES, tap a common one or type your own.', 'Pick the next due day and how many months until it repeats.', 'Press ADD DATE. When you mark it done it moves to the next due day by itself.'],
      },
      {
        h: 'SAVE FOR NEW EQUIPMENT',
        steps: ['Open REPLACEMENT FUND (6.11).', 'Check what each item would cost to replace today (the sheet figures to start), and the years it should last.', 'Press USE THIS AS WEAR IN THE COST OF A BLOCK.', 'Move the monthly amount into its own account after each month-end.'],
        text: ['This is a savings plan, not tax depreciation, so it needs no invoices.'],
      },
      {
        h: 'LOG A TRIP',
        steps: ['Open TRIP LOG (6.12).', 'Type the day, the kilometres there and back, and what the trip was for.', 'Press SAVE TRIP.'],
        text: ['Set the colones per kilometre once. The books still use the real fuel invoices you type in SPENDING, so nothing is counted twice.'],
      },
      {
        h: 'LOG A PURCHASE WITH ITS IVA',
        steps: ['Open CASH FLOW (6.2) and pick SPENDING + CASH IN.', 'Type the day, the line and the whole amount you paid.', 'Under IVA ON THE INVOICE press WORK OUT 13%, or WORK OUT 1% for a farm input bought at the reduced rate, or type the IVA shown on the invoice.', 'Type the e-invoice number and press SAVE.'],
        text: ['IVA only counts against what you owe when the supplier gave an e-invoice in your name. The cost in PROFIT AND LOSS is the amount less that IVA.', 'Supply bills are typed here too. A delivery booked in the SUPPLY MANIFEST (4.1) only moves stock. After BOOK DELIVERY the manifest offers TYPE THE BILL NOW, which opens this form filled in.'],
      },
      {
        h: 'KEEP A PHOTO OF A RECEIPT',
        steps: ['Open SPENDING + CASH IN and find the entry under TYPED ENTRIES.', 'Press RECEIPT on its line.', 'Press ADD RECEIPT PHOTO and take the picture, or pick one from the computer.'],
        text: ['The picture is shrunk and kept with the entry, in the backup too. Deleting the entry deletes its photos. A photo does not replace the e-invoice files, which you still keep for 5 years.'],
      },
      {
        h: 'RECALL A SUPPLIER BATCH',
        steps: ['Open TRACE + RECALL (5.8).', 'Under SUPPLIER BATCH type the number from the sack or box, or tap a batch on record.', 'Read the lots it went into and the buyers who got product from them.', 'Press COPY RECALL LIST.'],
        text: ['A lot only shows when the batch number was typed: on the delivery, on the substrate mix in RUN TRENDS (2.7), on the block lot for the box of grow bags, or on the grain run for the grain sack.'],
      },
      {
        h: 'CLOSE THE MONTH',
        steps: ['Match the month\'s e-invoices to the SALES LOG and file supplier invoices.', 'Type the ICE bill in POWER BILLS (6.6) and check MONEY OWED (5.6).', 'Count the cash and check the bank balance against 12-MONTH CASH FLOW (6.2). If they differ, something was not logged.', 'Log what you took out for the house as OWNER\'S PAY in SPENDING.', 'Move the month\'s amount into the REPLACEMENT FUND (6.11).', 'Make a backup in DATA VAULT (8.4).', 'Mark MONTH-END BOOKS done in TAX CALENDAR (6.10).'],
      },
      { h: 'GOOD TO KNOW', text: ['Electricity in the books comes from POWER BILLS (6.6). Supply deliveries and labour hours count as spending unless you switch them off, so they are not counted twice. Owner only.'] },
    ],
  },
]

export const TOOLS: GSection[] = [
  {
    key: 'SEARCH',
    title: 'SEARCH (1.3)',
    group: '1 BRIDGE',
    module: 'SEARCH',
    what: 'Find any record or screen, and change many records at once.',
    blocks: [
      {
        h: 'FIND A RECORD',
        steps: ['Type a code (B1020, BO-01) or a name in the box, or at the > prompt.', 'Results are grouped by kind. Tap one to open it.', 'A code that matches exactly opens straight away.'],
      },
      {
        h: 'CHANGE MANY AT ONCE',
        steps: [
          'Open CHANGE MANY AT ONCE (or type MANY).',
          'Choose what kind of records (lots, sales and so on) and filter to the ones you want.',
          'Tick them: TICK ALL ticks every match.',
          'Choose the one change (status, place, grade, paid or owed, delete).',
          'Check the preview, then apply. It is one UNDO step.',
        ],
      },
      { h: 'STOCK TAKE', text: ['Type STOCKTAKE to count many stock items and save once.'] },
    ],
  },
  {
    key: 'ASK',
    title: 'ASK MY/CO/L (1.2)',
    group: '1 BRIDGE',
    module: 'ASK',
    what: 'The farm assistant: ask in plain words, or tell it something to save.',
    blocks: [
      {
        h: 'ASK A QUESTION',
        steps: ['Type in the box, or at the > prompt: ASK words, or anything ending in ?', 'The answer comes only from your own records. It ends with a button for the screen it came from.', 'Try the EXAMPLES tab: tap one to ask it.'],
      },
      {
        h: 'SAVE BY SENTENCE',
        steps: ['Type for instance: log 4.2 kg from B1020, or power out.', 'A card shows what it understood. Nothing is saved yet.', 'Press CONFIRM (or type YES) to save, or CANCEL.', 'A saved change is one UNDO step and shows in HISTORY as made by the assistant.'],
      },
      {
        h: 'THE BRAIN',
        text: ['Without setup a rule-based brain answers the usual sentences quickly. On the ENGINE tab you can point the assistant at a language model running on a farm computer (Ollama, llama.cpp or LM Studio). It is never a cloud service. If the model is off or slow the rules answer.'],
      },
      { h: 'GOOD TO KNOW', text: ['Staff get no money answers and no buyer names. Questions it cannot answer from the records get a short refusal and a line on what you can ask.'] },
    ],
  },
  {
    key: 'HISTORY',
    title: 'EDIT HISTORY (8.3)',
    group: '8 MAINFRAME',
    module: 'HISTORY',
    what: 'Every change, who made it, UNDO, and the saving status. The screen is called HISTORY.',
    blocks: [
      {
        h: 'THE PAGES',
        items: [
          ['ALL EDITS', 'Every change, newest first: who, when, the old and new values. Tap a line to see that record.'],
          ['ONE RECORD', 'The whole life of one record. Open it from any record\'s history button.'],
          ['UNDO LIST', 'The changes you can still undo now.'],
          ['SAVING STATUS', 'Whether changes are saved here, synced, waiting for signal, or in conflict. This is the lamp, explained.'],
          ['GUESSES', 'Rules the app guessed, like how far back UNDO goes.'],
        ],
      },
      {
        h: 'PUT AN OLD VALUE BACK',
        steps: ['Open the change in ALL EDITS.', 'Open the record.', 'Use the restore button beside the old value.'],
      },
      { h: 'GOOD TO KNOW', text: ['Type a name under YOUR NAME FOR THE HISTORY so your changes are labelled with it. Until then they say OWNER. Owner only.'] },
    ],
  },
  {
    key: 'DATA',
    title: 'DATA VAULT (8.4)',
    group: '8 MAINFRAME',
    module: 'DATA',
    what: 'Backups, spreadsheets, restoring and the Google Sheet. The screen is called DATA.',
    blocks: [
      {
        h: 'MAKE A BACKUP',
        steps: ['Open BACK UP.', 'Press SAVE EVERYTHING (ZIP). A file downloads: the backup, a README and one spreadsheet for every table that has records. (BACKUP FILE ONLY (.JSON) downloads just the backup file.)', 'Move the file somewhere safe: a USB stick, your e-mail, another computer.', 'Do it every week at least. The main menu warns you when it is old.'],
      },
      {
        h: 'OTHER PAGES',
        items: [
          ['EXPORT SPREADSHEETS', 'One table as a CSV file you can open in a spreadsheet.'],
          ['RESTORE', 'Put a backup back.'],
          ['GOOGLE SHEET', 'Every record mirrored into one Google Sheet. Edits typed in the sheet come back into the app.'],
          ['GUESSES', 'The stale-backup rule and other guessed numbers.'],
        ],
      },
      {
        h: 'RESTORE A BACKUP',
        steps: ['Open RESTORE and pick the backup file.', 'The app shows what would change: how many records are added, changed or removed.', 'Choose ADD AND UPDATE (KEEP THE REST) or the exact restore. A RESTORE button appears with the number of changes.', 'Press it. It asks SURE? TAP AGAIN: press it a second time to really restore.', 'Everything restored is one UNDO step.'],
      },
      {
        h: 'LINK THE GOOGLE SHEET (ONCE)',
        steps: ['Open GOOGLE SHEET and press SHEETS.NEW to make an empty Google Sheet.', 'In the sheet open Extensions > Apps Script. Delete what is there. Press COPY SCRIPT in the app and paste it in. Press Save.', 'Press Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone (not Anyone with Google account). Press Deploy, then Allow.', 'Copy the Web app URL (it ends in /exec), paste it into SHEET ADDRESS and press SAVE.', 'Press SYNC NOW. The first sync makes a READ ME tab and one tab per record type.'],
      },
      {
        h: 'EDIT IN THE SHEET',
        steps: ['Change any white cell. The app picks it up within 5 minutes, or press SYNC NOW.', 'Add a record by typing in the first empty row. Type a strain code or lot code in the look-up column and the app finds the record.', 'Delete a record by typing DELETE in its _action cell. Deleting the whole row does not delete it: the app puts it back.', 'Each sync is one UNDO step, signed GOOGLE SHEET in HISTORY.'],
      },
      { h: 'GOOD TO KNOW', text: ['Restoring needs the file from the same app. A file from anywhere else is refused. Owner only.', 'In the sheet, grey cells and grey tabs (exchange rates, edit history, sensor readings) are read only. A value that does not fit is refused and listed under LISTED BY THE SYNC; the app value goes back into the sheet.'] },
    ],
  },
  {
    key: 'STAFF',
    title: 'CREW ACCESS (8.5)',
    group: '8 MAINFRAME',
    module: 'STAFF',
    what: 'Who is using this device and what they may open. The screen is called STAFF.',
    blocks: [
      {
        h: 'THE ROLES',
        items: [
          ['OWNER', 'Sees everything.'],
          ['STAFF', 'Logs the work and sees no money, history, data or textbook. TRADE DOCK, BURSAR and the COLD STORE are hidden.'],
        ],
      },
      {
        h: 'LOCK A DEVICE TO STAFF',
        steps: ['Type the OWNER PIN (4 to 12 digits) twice and press SAVE PIN.', 'Press LOCK THIS DEVICE TO STAFF. It asks SURE? TAP AGAIN: press it a second time.', 'To open the money screens again type the owner PIN on this screen.'],
      },
      { h: 'GOOD TO KNOW', text: ['In local mode this lock keeps a helper out of the money screens but is not real security, because the data sits in this browser. Real separation needs the database login. Five wrong PIN tries wait 30 seconds.'] },
    ],
  },
  {
    key: 'MANUAL',
    title: 'TEXTBOOK (8.2)',
    group: '8 MAINFRAME',
    module: 'MANUAL',
    what: 'The growing textbook. Private copy only.',
    blocks: [
      {
        h: 'WHAT IT IS',
        text: ['The textbook is the farm\'s own reference on growing. The WHY? buttons on other screens open the exact section a number came from.'],
      },
      { h: 'HOW TO USE IT', steps: ['Pick a chapter or section in the contents.', 'Tap a link to jump. BACK returns you to where you were.'] },
    ],
  },
  {
    key: 'GUIDE',
    title: 'USER GUIDE (8.1)',
    group: '8 MAINFRAME',
    module: 'GUIDE',
    what: 'This guide.',
    blocks: [
      {
        h: 'HOW TO USE IT',
        steps: ['Pick a page from the list at the left (on a phone, from the picker at the top). The pages are grouped by deck.', 'Or type a word in SEARCH THE GUIDE.', 'Type GUIDE on any screen to land on its page. GUIDE 5.6 opens the page for station 5.6.', 'Tap OPEN THIS SCREEN (or OPEN THIS DECK) to go to the screen the page is about.'],
      },
      { h: 'GOOD TO KNOW', text: ['There is a copy of this guide as a plain file, docs/USER-MANUAL.md in the app\'s repository, for printing. It is made from the same text.'] },
    ],
  },
]

export const MORE: GSection[] = [
  {
    key: 'WORDS',
    title: 'WORDS AND SHORT FORMS',
    group: 'MORE',
    what: 'What the farm words and codes mean.',
    blocks: [
      {
        h: 'THE LIST',
        items: [
          ['BE%', 'Fresh kg picked divided by dry kg of substrate, times 100.'],
          ['BLOCK', 'One bag of substrate with spawn.'],
          ['CART', 'A rack of blocks that moves together. It has a name like C-07.'],
          ['COGS', 'Cost of goods sold: what the mushrooms cost to make.'],
          ['FLUSH', 'One wave of mushrooms from a block.'],
          ['G1, G2', 'First and second grain spawn generations.'],
          ['ICE', 'Costa Rica\'s electricity utility. Its bill has a charge for energy and one for the highest demand.'],
          ['KNOCK', 'The day blocks are inoculated.'],
          ['LOT', 'Blocks knocked on the same day. Code like B1020.'],
          ['P0, P1, P2', 'Steps away from the stored master culture.'],
          ['RH', 'Relative humidity, in percent.'],
          ['SLANT, WATER TUBE', 'Ways to store a culture for months.'],
          ['T/E TEST', 'Test and expand: grow a test batch before using a stored culture in production.'],
          ['75X', 'The small sterilizer used in the lab.'],
        ],
      },
    ],
  },
  {
    key: 'TROUBLE',
    title: 'IF SOMETHING GOES WRONG',
    group: 'MORE',
    what: 'Common problems and what to try.',
    blocks: [
      {
        h: 'MY CHANGE IS WRONG',
        text: ['Press UNDO right away. If it was a while ago, open HISTORY and put the old value back.'],
      },
      {
        h: 'THE DATA LOOKS EMPTY ON A DIFFERENT DEVICE',
        text: ['In local mode each device keeps its own records. Make a backup on the device that has them (DATA VAULT, 8.4) and restore it on the other one.'],
      },
      {
        h: 'A BUTTON DOES NOTHING WHEN I TAP IT',
        text: ['Tip mode may be on. The ? TIPS button in the status line is lit. Tap it to turn tip mode off.'],
      },
      {
        h: 'I CANNOT OPEN A SCREEN',
        text: ['The answer bar above the prompt says why. A staff login cannot open money screens, history, data or the textbook. Ask the owner.'],
      },
      {
        h: 'THE SCREEN IS HARD TO READ',
        text: ['Press F6 for CLEAN mode in sunlight, or F5 to change the colour, or open TUNING (F3) and raise BRIGHTNESS or lower the glass strength. WIREFRAMES on the same screen brightens just the species models.'],
      },
      {
        h: 'THERE IS NO SOUND',
        text: ['Sound plays only when text appears, and phones only allow it after a tap. Check F4 shows MUTE (sound is on) and that the phone is not on silent.'],
      },
      {
        h: 'THE LAMP SAYS WAITING OR CONFLICT',
        text: ['WAITING means changes are saved on this device and still to be sent. CONFLICT means two devices changed the same record: open HISTORY, then SAVING STATUS, to see what was kept.'],
      },
    ],
  },
]
