# Daily: design rules

Every Daily page follows these. They come from the Fable design spec (`/mnt/project-files/app-plans/daily/daily-design-spec.md`) and the design review of 7 Dec 2026. A page that breaks one is not done.

## What a page is
1. **Top of every page answers "what needs me now?"** A row of key numbers (3 or 4), or an attention list with ages. Then the list. Then detail in an overlay.
2. **One page, one job.** Tabs inside a page only for different views of the same records (Log / Totals). No page reaches the Terminal: every station is native.
3. **Nothing shown twice on one screen.** If a job is in "Needs you", the work list leaves it out.
4. **Every entry has one obvious button** in the section colour at the top right (top of the page on the phone). "Log something" opens the same form through `nav.go(page, 'add')`.

## Numbers
5. **Daily has no maths of its own.** A sum lives in `src/lib`, has an expected-output test, and the Terminal calls the same function.
6. **Fair comparisons.** A week in progress is compared with the same days of last week (`weekToDate`), never with a whole week. Sparklines show finished weeks only. Labels say "so far" when the period is not over.
7. ₡ first, US$ second. Business prices are list + 13% IVA on top; feria prices are one round price with IVA inside. Say "before IVA" where a figure is net.
8. Dates read as people say them: "2 Dec", "5 days late", never `2026-12-02`.

## Charts
9. A chart answers one named question (its card title is the question or the measure). Bars for amounts over time, stacked only for parts of a whole, lines for rates, scatter for runs. Every chart has a readout line, a legend when it has more than one colour, "Show as table" and CSV.
10. The axis always reaches past the tallest value. Gridlines hairline. No 3D, no pies, no dual axes.

## Colour and type
11. Section colours as in the spec (Grow green, Lab violet, Stock amber, Sell blue, Money magenta, Farm teal, Library/Settings grey). **Red only for alarms and losses of money or crop**, always with a word or icon, never colour alone.
12. Space Grotesk for numbers and titles, Inter for text, tabular figures. 1 px hairlines; shadow only on things that float.

## Input
13. No native select, date, time or number inputs (tested). Pickers are in-app lists with search; numbers use the keypad on the phone and typed fields with +/- chips on the desktop.
14. Every save is one undo step with a one-sentence toast that says what happened. Every delete or reversal is two taps ("Sure? Tap again").
15. Forms say under the title what saving does. Required fields are few; the rest is under "More".

## Phone
16. Cards show the title and at most 4 fields (`card: false` drops a column that repeats the title). The full record opens on tap.
17. Targets at least 44 px (60 px on keypads and save). The last row clears the floating Log button.
18. Back is a link in the section name above the title, so the title keeps the full width.

## LEAN
19. Visual management: status is visible without opening anything (badges mean "something is waiting", never a count of stock).
20. Pull: weekly orders are the demand signal; stock, cold store and forecast pages show shortfall against orders.
21. Flow and waste: lead times (knock to first pick, pick to sale) and waste (surplus %, lost blocks, stale kilos) are measured, not guessed.
22. Standard work: checklists and pick lists are the steps, in order, with a tick.
