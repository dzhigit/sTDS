<?php

error_reporting(0);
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

  $qu="REPAIR TABLE `referers`";
  $result=mysql_query($qu);

  $qu="TRUNCATE TABLE `referers`";
  $result=mysql_query($qu);

  $qu="DELETE FROM `keys`";
  $result=mysql_query($qu);

  header("Location: refstats.php");

?>