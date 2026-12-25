/* Models whose records belong to a Universe and should be removed
when that Universe is deleted. */

const Character = require("./character");
const WorldArchiveEntry = require("./world-archive-entry");
const Chapter = require("./chapter");
const TimelineEvent = require("./timeline-event");
const TimelineSourcePlacement = require("./timeline-source-placement");

const universeChildModels = [
    Character,
    WorldArchiveEntry,
    Chapter,
    TimelineEvent,
    TimelineSourcePlacement
];

module.exports = universeChildModels;
