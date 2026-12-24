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

$qu="SELECT max(dt) AS dt FROM `keys`";
$result=mysql_query($qu);
$line=mysql_fetch_array($result);
$dt_m=$line['dt'];
$qu="INSERT INTO `keys` (dt, keyword) SELECT dt, query_string AS keyword FROM `stats` WHERE `dt` > '$dt_m' AND query_string <> ''";
$result=mysql_query($qu);


$qu="SELECT keyword qs, count(keyword) as count FROM `keys` WHERE keyword <> '' group by keyword order by keyword";
$result=mysql_query($qu);


$rez="";
while($line=mysql_fetch_array($result)){
  $key =trim($line['qs']);

  if(!stristr($key, "http") &&
     !stristr($key, "www") &&
     !stristr($key, "site:") &&
     !stristr($key, "url:") &&
     !stristr($key, "text:") &&
     !stristr($key, "id:") &&
     !stristr($key, ".com") &&
     !stristr($key, ".org") &&
     !stristr($key, ".net") &&
     !stristr($key, ".html") &&
     !stristr($key, "{key") &&
     !stristr($key, "???") &&
     !stristr($key, "title:") &&
     strlen($key) > 4 &&
     strlen($key) < 120
    )
  {
    $key = str_replace(",", " ", $key);
    $key = str_replace("?", " ", $key);
    $key = str_replace("\"", " ", $key);
    $key = str_replace("'", " ", $key);
    $key = str_replace("`", " ", $key);
    $key = str_replace("+", " ", $key);
    $key = str_replace("%20", " ", $key);
    $key = str_replace("-", " ", $key);
    $key = str_replace("\\", " ", $key);
    $key = str_replace("/", " ", $key);
    $key = str_replace("_", " ", $key);
    $key = str_replace(".", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $key = str_replace("  ", " ", $key);
    $rez.= trim($key)."\n";
  }
}

$tmpfile=mt_rand(1000000, 99999999).".tmp";
wr_file("tmp/".$tmpfile, $rez);

Header("Content-Type: application/octet-stream");
Header("Content-Length: ".filesize("tmp/".$tmpfile));
Header("Content-Disposition: attachment; filename=keys.txt");
readfile("tmp/".$tmpfile);
unlink("tmp/".$tmpfile);

?>
