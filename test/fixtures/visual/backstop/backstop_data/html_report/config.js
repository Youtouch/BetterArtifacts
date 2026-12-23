report({
  "testSuite": "BackstopJS",
  "tests": [
    {
      "pair": {
        "reference": "../bitmaps_reference/shop_Home_page_0_document_0_phone.png",
        "test": "../bitmaps_test/20261223-030000/shop_Home_page_0_document_0_phone.png",
        "selector": "document",
        "fileName": "shop_Home_page_0_document_0_phone.png",
        "label": "Home page",
        "requireSameDimensions": true,
        "misMatchThreshold": 0.1,
        "url": "x",
        "expect": 0,
        "viewportLabel": "phone",
        "diff": {
          "isSameDimensions": true,
          "dimensionDifference": {
            "width": 0,
            "height": 0
          },
          "rawMisMatchPercentage": 7.8125,
          "misMatchPercentage": "7.81",
          "analysisTime": 1
        },
        "diffImage": "../bitmaps_test/20261223-030000/failed_diff_shop_Home_page_0_document_0_phone.png"
      },
      "status": "fail"
    },
    {
      "pair": {
        "reference": "../bitmaps_reference/shop_Home_page_0_document_1_desktop.png",
        "test": "../bitmaps_test/20261223-030000/shop_Home_page_0_document_1_desktop.png",
        "selector": "document",
        "fileName": "shop_Home_page_0_document_1_desktop.png",
        "label": "Home page",
        "requireSameDimensions": true,
        "misMatchThreshold": 0.1,
        "url": "x",
        "expect": 0,
        "viewportLabel": "desktop",
        "diff": {
          "isSameDimensions": true,
          "dimensionDifference": {
            "width": 0,
            "height": 0
          },
          "misMatchPercentage": "0.00"
        }
      },
      "status": "pass"
    },
    {
      "pair": {
        "reference": "../bitmaps_reference/shop_Cart___empty_0_document_0_phone.png",
        "test": "../bitmaps_test/20261223-030000/shop_Cart___empty_0_document_0_phone.png",
        "selector": "document",
        "fileName": "shop_Cart___empty_0_document_0_phone.png",
        "label": "Cart / empty",
        "requireSameDimensions": true,
        "misMatchThreshold": 0.1,
        "url": "x",
        "expect": 0,
        "viewportLabel": "phone",
        "diff": {
          "isSameDimensions": true,
          "dimensionDifference": {
            "width": 0,
            "height": 0
          },
          "misMatchPercentage": "0.00"
        }
      },
      "status": "pass"
    },
    {
      "pair": {
        "reference": "../bitmaps_reference/shop_Cart___empty_0_document_1_desktop.png",
        "test": "../bitmaps_test/20261223-030000/shop_Cart___empty_0_document_1_desktop.png",
        "selector": "document",
        "fileName": "shop_Cart___empty_0_document_1_desktop.png",
        "label": "Cart / empty",
        "requireSameDimensions": true,
        "misMatchThreshold": 0.1,
        "url": "x",
        "expect": 0,
        "viewportLabel": "desktop",
        "error": "Reference file not found /home/runner/work/shop/shop/backstop_data/bitmaps_reference/shop_Cart___empty_0_document_1_desktop.png"
      },
      "status": "fail"
    }
  ],
  "id": "shop"
});