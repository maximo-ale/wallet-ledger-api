import dotenv from 'dotenv';

import { createTables } from './utils/createTables.js';
import { resetDB } from './utils/resetDB.js';

import app from './app.js';
dotenv.config({quiet: true});

const PORT = process.env.PORT || 3000;

// await resetDB();

await createTables();

app.listen(PORT, () => {
    console.log(`App listening on port ${PORT}`);
});