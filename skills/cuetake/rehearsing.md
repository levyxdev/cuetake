# Rehearsing a Scenario

A Rehearsal is the Scenario played on a page held open for you, in the browser, viewport and login `record` uses. A path found in any other browser is a guess: the page may show another login, language, layout or state there. A desktop App has no Rehearsal; write its Scenario from `tree <app>` ([apps.md](apps.md)).

## Build the path

1. Write the `.mjs` file with its `config`, and `prepare` when the page needs one: one that shows a loading screen first needs the wait for its first real element there. Leave `run` out.
2. `rehearse <scenario.mjs>` opens the page, lists its elements and holds it. Pass the flags you will record with: `--auth-profile`, `--look`, `--narration`.
3. Walk the story one action at a time with `step`. Each step that works is added to `run`, above the line `// cuetake step adds here`, and prints what it changed:

   ```sh
   scripts/cuetake step demo.mjs <<'EOF'
   await d.click(ref('e12'));
   await d.page.getByRole('dialog', { name: 'New project' }).waitFor();
   EOF
   ```

   - `ref('e12')` is the element listed as `[ref=e12]`. The Scenario gets the locator that picks it out alone. When that locator holds something that will differ next time, such as a count or a date, write your own.
   - End each step on the wait for what it brought, as above. That wait is what keeps the next action from running early.
   - A step sees the file's imports and helpers, and `d.page` is the Tab in front. A `const` lasts for its own step.
   - `return` reads the page and adds nothing: `return await d.page.getByRole('status').textContent()`. `--try` runs an action without adding it, which is how to look around a product before its path is known.
   - `tree <scenario.mjs>` lists the elements again; the command also names a screenshot of the page.
4. Add to `run` what the viewer needs, as far as this demo does: pacing, shots, Lines, Masks, the checks of each reveal and the evidence it returns ([directing.md](directing.md)).
5. `rehearse` again. It plays the whole Scenario from the start page, which finds the step that worked only because of what you tried before it.

**Done when `rehearse` prints "The Scenario ran to its end"** for the file exactly as you will record it.

## When a step or the Scenario fails

The page is held as it was at the failure, with the error, the elements and a screenshot printed. Read them, then find what works there with `step`, correct that line in the file, and `rehearse` again. A step that failed may have acted before it failed; `rehearse` starts clean.

A Rehearsal is stricter than a Take, so what passes here has time to spare there: it acts four times faster, cuts each `d.wait` to at most a second, and in `run` gives a page 10 s unless the call names its `timeout`. When a step runs ahead of the page, wait for the element rather than longer: `locator.waitFor()`, with `{ timeout: 120_000 }` for something slow, such as a generated reply.

A failed `record` leaves the same in its Take, `failure.png` and `failure.txt`. Rehearse before recording again.

## Real actions

A Rehearsal acts for real each time it plays, and so does the Take after it. An action that sends, pays, publishes, deletes or spends a quota can run on a test account, or have its request answered in `prepare`; one that would do it for real needs the user's word before the first step that does it. When the data a run leaves would change the next one, `prepare` puts it back.
