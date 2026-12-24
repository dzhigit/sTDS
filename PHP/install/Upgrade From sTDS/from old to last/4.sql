ALTER TABLE `keys` ADD `kcoun` BIGINT NOT NULL DEFAULT '1';

ALTER TABLE `keys` ADD INDEX ( `kcoun` ) ;

ALTER TABLE `referers` ADD `rcoun` BIGINT NOT NULL DEFAULT '1';

ALTER TABLE `referers` ADD INDEX ( `rcoun` ) ;