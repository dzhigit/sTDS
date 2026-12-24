ALTER TABLE `stats` CHANGE `ref` `ref` VARCHAR( 255 ) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL;

ALTER TABLE `stats` CHANGE `refref` `refref` VARCHAR( 255 ) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL;

ALTER TABLE `stats` CHANGE `out_url` `out_url` VARCHAR( 255 ) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL;

ALTER TABLE `outs` CHANGE `ustat` `ustat` VARCHAR( 40 ) CHARACTER SET cp1251 COLLATE cp1251_general_ci NOT NULL;
