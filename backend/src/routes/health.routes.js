// @ts-check
const express = require('express');
const { getHealth } = require('../controllers/health.controller');

/** @type {import('express').Router} */
const router = express.Router();

router.get('/', getHealth);

module.exports = router;
