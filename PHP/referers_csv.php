<?php

error_reporting(E_ERROR);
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

$qu="SELECT max(dt) AS dt FROM `referers`";
$result=mysql_query($qu);
$line=mysql_fetch_array($result);
$dt_m=$line['dt'];
$qu="INSERT INTO `referers` (dt, referers) SELECT dt, ref AS referers FROM `stats` WHERE `dt` > '$dt_m' AND ref <> ''";
$result=mysql_query($qu);


$qu="SELECT referers, count(referers) as count FROM `referers` WHERE referers <> '' group by referers order by count desc";
$result=mysql_query($qu);


$rez="";
while($line=mysql_fetch_array($result)){
  $rez.=trim($line['referers']);
  $rez.=";".$line['count']."\n";
}

$tmpfile=mt_rand(1000000, 99999999).".tmp";
wr_file("tmp/".$tmpfile, $rez);

Header("Content-Type: application/octet-stream");
Header("Content-Length: ".filesize("tmp/".$tmpfile));
Header("Content-Disposition: attachment; filename=referers.csv");
readfile("tmp/".$tmpfile);
unlink("tmp/".$tmpfile);

?>
