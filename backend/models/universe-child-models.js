/* This file is used for all data entries to be children of
chosen universes. It is updated as each core function is implemented. */
const Character = require("./character");
const WorldArchiveEntry = require("./world-archive-entry");
const Chapter = require("./chapter");

const universeChildModels = [
    Character,
    WorldArchiveEntry,
    Chapter
];

module.exports = universeChildModels;