CREATE TABLE `keys` (
`id` INT( 10 ) NOT NULL AUTO_INCREMENT COMMENT 'ID',
`dt` DATETIME NOT NULL,
`keyword` VARCHAR( 255 ) NOT NULL COMMENT 'Кей',
PRIMARY KEY ( `id` )
) ENGINE = MYISAM DEFAULT CHARSET=cp1251;

ALTER TABLE `outs_stat` ADD `sale` INT( 10 ) NOT NULL DEFAULT '0' COMMENT 'Sale Traffic';
ALTER TABLE `outs` ADD `is_sale` TINYINT( 4 ) NOT NULL DEFAULT '0' COMMENT 'This is Sale OUT?';
ALTER TABLE `outs` ADD `ustat` VARCHAR( 32 ) NOT NULL;
ALTER TABLE `stats` ADD INDEX ( `ip` );
ALTER TABLE `filters` ADD INDEX ( `active` );
ALTER TABLE `out2s` ADD INDEX ( `sid` );
ALTER TABLE `outs` ADD INDEX ( `active` );
ALTER TABLE `outs` ADD INDEX ( `reserved` );
ALTER TABLE `outs` ADD INDEX ( `exitout` );
ALTER TABLE `filt2o` ADD INDEX ( `oid` );
ALTER TABLE `filters` ADD INDEX ( `type` );
ALTER TABLE `filters` ADD INDEX ( `act` );

ALTER TABLE `outs` ADD `upbot_disabled` TINYINT( 4 ) NOT NULL DEFAULT '0' COMMENT 'Деактивировано UpTime ботом' AFTER `active`;
ALTER TABLE `outs` ADD INDEX ( `upbot_disabled` );

UPDATE `outs` SET `is_sale` = 0;
UPDATE `outs_stat` SET `sale` = 0;
UPDATE `outs` SET `ustat` = 'asKJDUBd32db9b9DDNIIUWjc4' WHERE `ustat` = '';
UPDATE `outs` SET `upbot_disabled` = 0;

ALTER TABLE `outs_stat` ADD INDEX ( `hits` );
ALTER TABLE `outs_stat` ADD INDEX ( `unics` );
ALTER TABLE `outs_stat` ADD INDEX ( `sale` );
ALTER TABLE `stats` ADD INDEX ( `oid` );
ALTER TABLE `stats` ADD INDEX ( `country` );
ALTER TABLE `stats` ADD INDEX ( `ref` );
ALTER TABLE `stats` ADD INDEX ( `ua` );
ALTER TABLE `stats` ADD INDEX ( `se` );
ALTER TABLE `stats` ADD INDEX ( `query_string` );
ALTER TABLE `stats` ADD INDEX ( `out_url` );
ALTER TABLE `stats` ADD INDEX ( `refref` );
ALTER TABLE `keys` ADD INDEX ( `dt` );
ALTER TABLE `schems` ADD INDEX ( `name` );
ALTER TABLE `settings` ADD INDEX ( `value` );
ALTER TABLE `settings` ADD INDEX ( `name` );

