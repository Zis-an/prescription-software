/** Shared pad frequency labels (EN · BN). Used by doctor padPrint via inline copy if needed. */
(function (root) {
  var FREQ_OPTIONS = [
    { value: "Once daily", labelEn: "Once daily", labelBn: "দিনে ১ বার", aliases: ["OD", "od"] },
    { value: "Twice daily", labelEn: "Twice daily", labelBn: "দিনে ২ বার", aliases: ["BID", "BD", "bd"] },
    {
      value: "Three times daily",
      labelEn: "Three times daily",
      labelBn: "দিনে ৩ বার",
      aliases: ["TID", "TDS", "tds"],
    },
    {
      value: "Four times daily",
      labelEn: "Four times daily",
      labelBn: "দিনে ৪ বার",
      aliases: ["QID", "QDS", "qds"],
    },
    {
      value: "Every 6 hours as needed",
      labelEn: "Every 6 hours as needed",
      labelBn: "প্রয়োজনে প্রতি ৬ ঘণ্টায়",
      aliases: ["q6h PRN", "SOS", "PRN"],
    },
    { value: "Every 8 hours", labelEn: "Every 8 hours", labelBn: "প্রতি ৮ ঘণ্টায়", aliases: ["q8h"] },
    { value: "At bedtime", labelEn: "At bedtime", labelBn: "ঘুমানোর সময়", aliases: ["HS", "QHS", "OD night"] },
    {
      value: "Immediately (one dose)",
      labelEn: "Immediately (one dose)",
      labelBn: "এখনই (এক ডোজ)",
      aliases: ["STAT"],
    },
  ];

  function normalizeFrequency(raw) {
    var t = String(raw || "").trim();
    if (!t) return FREQ_OPTIONS[0].value;
    var lower = t.toLowerCase();
    for (var i = 0; i < FREQ_OPTIONS.length; i++) {
      var o = FREQ_OPTIONS[i];
      if (o.value.toLowerCase() === lower || o.labelBn === t) return o.value;
      for (var j = 0; j < o.aliases.length; j++) {
        if (o.aliases[j].toLowerCase() === lower) return o.value;
      }
    }
    return t;
  }

  function formatFrequency(raw, locale) {
    var value = normalizeFrequency(raw);
    var opt = null;
    for (var i = 0; i < FREQ_OPTIONS.length; i++) {
      if (FREQ_OPTIONS[i].value === value) {
        opt = FREQ_OPTIONS[i];
        break;
      }
    }
    if (!opt) return String(raw || "").trim();
    if (locale === "en") return opt.labelEn;
    if (locale === "bn") return opt.labelBn;
    return opt.labelEn + " · " + opt.labelBn;
  }

  root.ClinicalOsFrequency = { normalizeFrequency: normalizeFrequency, formatFrequency: formatFrequency };
})(typeof window !== "undefined" ? window : globalThis);
