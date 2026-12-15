/* This file is used for all data entries to be children of
chosen universes, will be updated accordingly for each of the four functions */

/* For now, it will only be used for Character Studio and World Archive */
const Character = require("./character");
const WorldArchiveEntry = require("./world-archive-entry");

const universeChildModels = [
    Character,
    WorldArchiveEntry
];

module.exports = universeChildModels;
