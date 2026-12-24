CREATE TABLE IF NOT EXISTS `referers` (
  `id` int(10) NOT NULL auto_increment COMMENT 'ID',
  `dt` datetime NOT NULL,
  `referers` varchar(255) character set utf8 collate utf8_unicode_ci NOT NULL COMMENT 'HTTP Referer',
  PRIMARY KEY  (`id`),
  KEY `referers` (`referers`),
  KEY `dt` (`dt`)
) ENGINE=MyISAM  DEFAULT CHARSET=cp1251;

ALTER TABLE `stats` CHANGE `query_string` `query_string` VARCHAR( 255 ) CHARACTER SET utf8 COLLATE utf8_unicode_ci NOT NULL;
ALTER TABLE `keys` CHANGE `keyword` `keyword` VARCHAR( 255 ) CHARACTER SET utf8 COLLATE utf8_unicode_ci NOT NULL COMMENT ' ÂÈ';
update stats set query_string='' where query_string like '%\?\?%'
