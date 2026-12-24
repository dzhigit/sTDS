<?php
include (dirname(__FILE__)."/config.php");
include (dirname(__FILE__)."/functions.php");

/**
 * cron.php
 * Планировщик задач. Запускать через cron один раз в сутки.
 *
 * @version $Id$
 * @copyright 2008
 */

echo "Wait...";
flush();
$qu="SELECT max(dt) AS dt FROM `keys`";
$result=mysql_query($qu); //...и их статы...
$line=mysql_fetch_array($result);
$dt_m=$line['dt'];
$qu="INSERT INTO `keys` (dt, keyword) SELECT dt, query_string AS keyword FROM `stats` WHERE `dt` > '$dt_m' AND query_string <> ''";
$result=mysql_query($qu); //...и их статы...


$qu="SELECT keyword qs, count(keyword) as count FROM `keys` WHERE keyword <> '' group by keyword order by count desc LIMIT 0,1000";
$result=mysql_query($qu); //...и их статы...


$qu="SELECT max(dt) AS dt FROM `referers`";
$result=mysql_query($qu); //...и их статы...
$line=mysql_fetch_array($result);
$dt_m=$line['dt'];
$qu="INSERT INTO `referers` (dt, referers) SELECT dt, ref AS referers FROM `stats` WHERE `dt` > '$dt_m' AND ref <> ''";
$result=mysql_query($qu); //...и их статы...

$qu="SELECT count(referers) as count FROM `referers`";
$result=mysql_query($qu); //...и их статы...
$line=mysql_fetch_array($result);
$kcount = $line['count'];

$qu="SELECT referers, count(referers) as count FROM `referers` WHERE referers <> '' group by referers order by count desc LIMIT 0,100";
$result=mysql_query($qu); //...и их статы...
//$line = mysql_fetch_array($result);

//Очистка устаревших статсов и их архивация в папку archive/stats
if($global_settings['stats_do_arch']){
  do_stats_arch();
} // if
//***********************//

//Оптимизируем таблицы
$qu="REPAIR TABLE `filt2o` , `filters` , `out2s` , `outs` , `outs_stat` , `schems` , `settings` , `stats`, `keys`, `referers`";
$result=mysql_query($qu);

//Оптимизируем таблицы
$qu="OPTIMIZE TABLE `filt2o` , `filters` , `out2s` , `outs` , `outs_stat` , `schems` , `settings` , `stats`, `keys`, `referers`";
$result=mysql_query($qu);
//***********************//
echo "Ok!";
flush();
?>