<?php
$server_time=date("Y-m-d H:i:s");
echo '
<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">
<html>
<head>
<title>sTDS 2.0 MOD JackSoft</title>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; Windows-1251">
<META HTTP-EQUIV="Pragma" content ="no-cache">
<link rel="STYLESHEET" type="text/css" href="img/style.css">
<meta HTTP-EQUIV="Pragma" CONTENT="no-cache">
</head>
<body>
<table border="1" cellpadding="0" cellspacing="0" width="98%" align="center">
<tr>
<td bgcolor="#FFFFFF">
<br>
<table border="0" cellpadding="0" cellspacing="0" width="98%" align="center">
<tr>
<td valign="top">

  <table border="0" cellpadding="0" cellspacing="0" width="100%" align="center">
  <tr>
  <td><img src="img/header1.jpg" width="10" height="108" alt="" border="0"></td>
  <td background="img/bg_header.jpg" width="100%">
<div class="header">sTDS 2.0 MOD JackSoft';

require_once ("version.php");

echo "
</div>
<div class=\"subheader\">{$version}</div>
<div class=\"time\">Server Time: ";
echo $server_time . " (".$global_settings['time_offset']." hr)";
echo '</div>
  </td>
  <td><img src="img/header2.jpg" width="11" height="108" alt="" border="0"></td>
  </tr>
  </table>

</td>
</tr>
<tr>
<td height="30" class="menu">
<div class="pl25">
<!--Menu start-->
<a class="menu" href="index.php">Home</a> | <a class="menu" href="stats.php">Stats</a> | <a class="menu" href="countrystats.php">Country Stats</a> | <a class="menu" href="stats_daily.php">Daily Stats</a>| <a class="menu" href="keystats.php" target="_blank">Stats Keyword</a> | <a class="menu" href="refstats.php" target="_blank">Stats Referers</a> | <a class="menu" href="settings.php">Settings</a> | <a class="menu" href="cron.php" target="_blank">Optimize DB</a> | <a class="menu" href="uptimebot.php" target="_blank">UpTime Bot</a> | <a class="menu" href="http://www.simpletds.com/manuals" target="_blank">Original sTDS Help</a> | <a class="menu" href="support.html">MOD Support</a> | <a class="menu" href="sefinder.php" target="_blank">SE BOT Finder</a> | <a class="menu" href="index.php?ppp=out">Exit</a>

<!--Menu end-->
</div>
</td>
</tr>
<tr>
<td bgcolor="#FFFFFF" valign="top">
<!--Content start-->
<br>
';

?>