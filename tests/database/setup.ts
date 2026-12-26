import { createEmptyDatabase } from "../empty-database.ts";
import { TEST_DATABASE_URL } from "./helpers.ts";

export default () => createEmptyDatabase(TEST_DATABASE_URL);
