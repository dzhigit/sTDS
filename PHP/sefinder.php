<?php

include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

if($is_ip_access == '1')
{
  $is_denied = true;
  $ip=getip(); //IP-адрес серфера
  $ccc = sizeof($ip_access);
  for($i=0; $i<$ccc; $i++)
  {
   if(eregi("^{$ip_access[$i]}", $ip))
   {
    $is_denied = false;
    break;
   }
  }
 if($is_denied == true)
 {
    header('HTTP/1.1 403 Forbidden');
    die("<h1>403 Forbidden</h1>");
 }
}

include_once (dirname(__FILE__)."/login.php");
include_once (dirname(__FILE__)."/header.php");
set_time_limit(0);
error_reporting(E_ERROR);

$min_ip_count = 10;
$bots = "google|msn|yahoo|bing|bot|spider|twitter|aol|security|microsoft|baidu|aport|crawler|police|slurp|archive|yandex|rambler|mail|meta|search|alltheweb|ask|suche|qip|poisk|aport|nigma|webalta";

$sql = "SELECT t.ip as ipt FROM (SELECT ip, count(ip) as cip FROM `stats` GROUP BY ip order by cip desc) t WHERE t.cip >= {$min_ip_count} ORDER BY ipt";
$result=mysql_query($sql);
echo "Start analising...<br>";
flush();

while($line=mysql_fetch_array($result)){
  $ip = $line['ipt'];
  $hostname = gethostbyaddr($line['ipt']);
  if(eregi($bots, $hostname)) 
   {
    if(!isBot($ip))
     {
      $qu = "insert into `se_bots` values (null, '{$ip}', '$hostname')";
      $ins=mysql_query($qu);
      echo "IP:".$ip." Reverse IP:".$hostname." -> <font color=red><b>Bots!</b></font><br>";
     }
   }
  else
   {
    echo "IP:".$ip." Reverse IP:".$hostname." -> <font color=black><b>Bots??? Add Reverse Info Into sefinder.php [\$bots]</b></font><br>";
   }
}

echo "End analising!<br>";
flush();

?>