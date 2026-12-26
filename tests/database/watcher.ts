/** A second server process for the test: prints the version of each state that a screen would get. */
import { createPool } from "#server/database.ts";
import { createDayLoader } from "#server/day.ts";
import { Feed } from "#server/feed.ts";
import { listenForChanges } from "#server/listener.ts";
import { TEST_DATABASE_URL, clinic } from "./helpers.ts";

const feed = new Feed(createDayLoader(createPool(TEST_DATABASE_URL), clinic));
listenForChanges(TEST_DATABASE_URL, () => {
  feed.refresh();
});
feed.watch(
  (day) => {
    console.log(day.version);
  },
  () => {
    process.exit(1);
  },
);
