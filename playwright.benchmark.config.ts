import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests/benchmark',workers:1,retries:0,reporter:'list',timeout:300_000,outputDir:'benchmark-results'});
