-- COST ONLY / DO NOT EXECUTE: complete population input for dedup and daily theme counts
SELECT GKGRECORDID, DATE, SourceCollectionIdentifier, SourceCommonName,
 DocumentIdentifier, Themes, V2Themes, V2Locations, V2Tone, TranslationInfo, Extras
FROM `gdelt-bq.gdeltv2.gkg_partitioned`
WHERE _PARTITIONTIME >= TIMESTAMP('2015-01-31')
 AND _PARTITIONTIME < TIMESTAMP('2015-03-01')
 AND DATE >= 20150131150000 AND DATE < 20150228150000;
