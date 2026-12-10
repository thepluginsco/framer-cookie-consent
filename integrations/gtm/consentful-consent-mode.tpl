___INFO___

{
  "type": "TAG",
  "id": "cvt_consentful_consent_mode",
  "version": 1,
  "securityGroups": [],
  "displayName": "Consentful - Consent Mode",
  "categories": ["UTILITY", "ADVERTISING", "ANALYTICS"],
  "brand": {
    "id": "brand_consentful",
    "displayName": "Consentful"
  },
  "description": "Sets Google Consent Mode v2 defaults for sites using the Consentful cookie banner, and restores a returning visitor's choice from the cc_consent cookie. Consentful sends the live consent updates. Fire on the Consent Initialization - All Pages trigger.",
  "containerContexts": ["WEB"]
}


___TEMPLATE_PARAMETERS___

[
  {
    "type": "SELECT",
    "name": "defaultState",
    "displayName": "Default before the visitor chooses",
    "macrosInSelect": false,
    "selectItems": [
      { "value": "denied", "displayValue": "Denied (opt-in: EU, UK, Switzerland)" },
      { "value": "granted", "displayValue": "Granted (opt-out: e.g. most of the US)" }
    ],
    "simpleValueType": true,
    "defaultValue": "denied"
  },
  {
    "type": "TEXT",
    "name": "regions",
    "displayName": "Only for these regions (ISO codes, comma separated; empty = everywhere)",
    "simpleValueType": true,
    "defaultValue": ""
  },
  {
    "type": "TEXT",
    "name": "waitForUpdate",
    "displayName": "Wait for update (ms)",
    "simpleValueType": true,
    "defaultValue": "500",
    "valueValidators": [{ "type": "NON_NEGATIVE_NUMBER" }]
  },
  {
    "type": "TEXT",
    "name": "analyticsCategory",
    "displayName": "Consentful category id for analytics_storage",
    "simpleValueType": true,
    "defaultValue": "analytics"
  },
  {
    "type": "TEXT",
    "name": "marketingCategory",
    "displayName": "Consentful category id for ad_storage, ad_user_data, ad_personalization",
    "simpleValueType": true,
    "defaultValue": "marketing"
  },
  {
    "type": "TEXT",
    "name": "cookieName",
    "displayName": "Consentful cookie name",
    "simpleValueType": true,
    "defaultValue": "cc_consent"
  },
  {
    "type": "CHECKBOX",
    "name": "urlPassthrough",
    "checkboxText": "URL passthrough",
    "simpleValueType": true,
    "defaultValue": false
  },
  {
    "type": "CHECKBOX",
    "name": "adsDataRedaction",
    "checkboxText": "Redact ads data while ad_storage is denied",
    "simpleValueType": true,
    "defaultValue": true
  }
]


___SANDBOXED_JS_FOR_WEB_TEMPLATE___

const setDefaultConsentState = require('setDefaultConsentState');
const updateConsentState = require('updateConsentState');
const getCookieValues = require('getCookieValues');
const decodeUriComponent = require('decodeUriComponent');
const gtagSet = require('gtagSet');
const JSON = require('JSON');
const makeNumber = require('makeNumber');

const base = data.defaultState === 'granted' ? 'granted' : 'denied';
const defaults = {
  ad_storage: base,
  analytics_storage: base,
  ad_user_data: base,
  ad_personalization: base,
  functionality_storage: 'granted',
  security_storage: 'granted',
  wait_for_update: makeNumber(data.waitForUpdate) || 500
};
const regions = (data.regions || '').split(',').map((r) => r.trim()).filter((r) => r.length > 0);
if (regions.length > 0) defaults.region = regions;
setDefaultConsentState(defaults);

if (data.urlPassthrough) gtagSet('url_passthrough', true);
if (data.adsDataRedaction) gtagSet('ads_data_redaction', true);

// Returning visitor: apply the stored choice right away.
const raw = getCookieValues(data.cookieName || 'cc_consent')[0];
if (raw) {
  const state = JSON.parse(decodeUriComponent(raw));
  const cats = state && state.categories;
  if (cats) {
    const analytics = cats[data.analyticsCategory] === true ? 'granted' : 'denied';
    const ads = cats[data.marketingCategory] === true ? 'granted' : 'denied';
    updateConsentState({
      analytics_storage: analytics,
      ad_storage: ads,
      ad_user_data: ads,
      ad_personalization: ads
    });
  }
}

data.gtmOnSuccess();


___WEB_PERMISSIONS___

[
  {
    "instance": {
      "key": { "publicId": "access_consent", "versionId": "1" },
      "param": [
        {
          "key": "consentTypes",
          "value": {
            "type": 2,
            "listItem": [
              { "type": 3, "mapKey": [{ "type": 1, "string": "consentType" }, { "type": 1, "string": "read" }, { "type": 1, "string": "write" }], "mapValue": [{ "type": 1, "string": "ad_storage" }, { "type": 8, "boolean": true }, { "type": 8, "boolean": true }] },
              { "type": 3, "mapKey": [{ "type": 1, "string": "consentType" }, { "type": 1, "string": "read" }, { "type": 1, "string": "write" }], "mapValue": [{ "type": 1, "string": "analytics_storage" }, { "type": 8, "boolean": true }, { "type": 8, "boolean": true }] },
              { "type": 3, "mapKey": [{ "type": 1, "string": "consentType" }, { "type": 1, "string": "read" }, { "type": 1, "string": "write" }], "mapValue": [{ "type": 1, "string": "ad_user_data" }, { "type": 8, "boolean": true }, { "type": 8, "boolean": true }] },
              { "type": 3, "mapKey": [{ "type": 1, "string": "consentType" }, { "type": 1, "string": "read" }, { "type": 1, "string": "write" }], "mapValue": [{ "type": 1, "string": "ad_personalization" }, { "type": 8, "boolean": true }, { "type": 8, "boolean": true }] },
              { "type": 3, "mapKey": [{ "type": 1, "string": "consentType" }, { "type": 1, "string": "read" }, { "type": 1, "string": "write" }], "mapValue": [{ "type": 1, "string": "functionality_storage" }, { "type": 8, "boolean": true }, { "type": 8, "boolean": true }] },
              { "type": 3, "mapKey": [{ "type": 1, "string": "consentType" }, { "type": 1, "string": "read" }, { "type": 1, "string": "write" }], "mapValue": [{ "type": 1, "string": "security_storage" }, { "type": 8, "boolean": true }, { "type": 8, "boolean": true }] }
            ]
          }
        }
      ]
    },
    "clientAnnotations": { "isEditedByUser": true },
    "isRequired": true
  },
  {
    "instance": {
      "key": { "publicId": "get_cookies", "versionId": "1" },
      "param": [
        { "key": "cookieAccess", "value": { "type": 1, "string": "specific" } },
        { "key": "cookieNames", "value": { "type": 2, "listItem": [{ "type": 1, "string": "cc_consent" }] } }
      ]
    },
    "clientAnnotations": { "isEditedByUser": true },
    "isRequired": true
  },
  {
    "instance": {
      "key": { "publicId": "write_data_layer", "versionId": "1" },
      "param": [
        { "key": "keyPatterns", "value": { "type": 2, "listItem": [{ "type": 1, "string": "url_passthrough" }, { "type": 1, "string": "ads_data_redaction" }] } }
      ]
    },
    "clientAnnotations": { "isEditedByUser": true },
    "isRequired": true
  }
]


___TESTS___

scenarios: []


___NOTES___

Created for Consentful (Tier B #10). Server-side GTM: set your tagging server URL in the Consentful editor (Consent Mode → Server-side tagging URL) or in your Google tag's server_container_url; the Consent Mode state travels with every hit (gcs/gcd), and server tags honour it.
