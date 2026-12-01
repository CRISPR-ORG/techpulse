// models/index.js
// Central export for all model services

const storiesService = require("./storiesService");
const articlesService = require("./articlesService");
const sourcesService = require("./sourcesService");
const storyClicksService = require("./storyClicksService");
const adminService = require("./adminService");
const subscribersService = require("./subscribersService");

module.exports = {
  storiesService,
  articlesService,
  sourcesService,
  storyClicksService,
  adminService,
  subscribersService,
};
