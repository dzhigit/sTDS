<?php

error_reporting(E_ERROR);
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

if($is_ip_access == '1')
{
  $is_denied = true;
  $ip=getip(); //IP- ¤аҐб бҐадҐа 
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


echo '
<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">
<html>
<head>
<meta http-equiv="content-type" content="text/html; charset=Windows-1251">
<title>TDS</title>
<link rel="STYLESHEET" type="text/css" href="img/style.css">
</head>
<body>
';

$page=@rr('page');
if(!isset($page))
  $page=1;

$u_stat_hash=gg('h');

$qu="SELECT max(dt) AS dt FROM `referers`";
$result=mysql_query($qu);
$line=mysql_fetch_array($result);
$dt_m=$line['dt'];
$qu="INSERT INTO `referers` (dt, referers) SELECT dt, ref AS referers FROM `stats` WHERE `dt` > '$dt_m' AND ref <> ''";
$result=mysql_query($qu);

$qu="SELECT count(referers) as count FROM `referers`";
$result=mysql_query($qu);
$line=mysql_fetch_array($result);
$kcount = $line['count'];

$qu="SELECT referers, count(referers) as count FROM `referers` WHERE referers <> '' group by referers order by count desc LIMIT 0,100";
$result=mysql_query($qu);

$where="";
$url_add="";

echo "<b>TOP 100 Referers (All Referers in base: $kcount)</b>";
echo "<hr>Export ALL Referers into: | <a href='referers_csv.php'>CSV</a> | <a href='referers_txt.php'>TXT</a> | <a href='delrefs.php'><<= Delete All Referers =>></a> |<hr>";
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30' align=center>";
echo "Referers";
echo "</td><td align=center>";
echo "Count";
echo "</td>";
$sch=0;
$ii=0;
$sch=0;
$shad="#E0E0E0";
$light="#FFFFFF";
$stat_style=" border:1px solid #84D878;
        text-decoration:none;
        margin:2px;
        padding:2px;
        color:#84D878;
        font-size:9px;
        ";

$fl = true;
while($line=mysql_fetch_array($result)){
  if($fl)
    $col=$shad;
  else
    $col=$light;
  echo "<tr style='background:$col'><td id='c$sch'>";
  echo trim($line['referers']);
  echo "</td><td align=center>";
  echo $line['count'];
  echo "</td></tr>";
}
echo "</table><br/>";
?>
<!--Content end-->
</td>
</tr>
</table>
<br />
</td>
</tr>
</table>