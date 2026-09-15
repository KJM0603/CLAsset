-- COST ONLY / DO NOT EXECUTE: complete detail input column scan
SELECT GKGRECORDID, DATE, SourceCollectionIdentifier, SourceCommonName,
 DocumentIdentifier, Themes, V2Themes, V2Locations, V2Persons,
 V2Organizations, V2Tone, TranslationInfo, Extras
FROM `gdelt-bq.gdeltv2.gkg_partitioned`
WHERE _PARTITIONTIME >= TIMESTAMP('2015-02-28')
 AND _PARTITIONTIME < TIMESTAMP('2026-08-01')
 AND DATE >= 20150228150000 AND DATE < 20260731150000;
