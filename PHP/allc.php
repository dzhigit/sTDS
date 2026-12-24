<head>
<link rel="STYLESHEET" type="text/css" href="img/style.css">
</head>
<?php
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");
include_once (dirname(__FILE__)."/login.php");
include_once (dirname(__FILE__)."/geoip/country.php");
?>
<script language=javascript>
function addc(sss) {
	var obj = document.getElementById("c"+sss);
	var inp = document.getElementById("cc");
	inp.value = inp.value+obj.innerHTML+",";
}
function remc(sss) {
	var obj = document.getElementById("c"+sss);
	var inp = document.getElementById("cc");
	inp.value = inp.value+"!"+obj.innerHTML+",";
}
</script>
<input id="cc" name="Name" type="text"
	style="width: 95%; position: fixed;" value="ALL,">
<table border='1' cellpadding='4' width='100%'>
	<tr background='img/bg_table.jpg'>
		<td><strong>CC</strong></td>
		<td><strong>Country Name</strong></td>
		<td><strong>Opt.</strong></td>
	</tr>
<?php
for($i=0; $i<sizeof($GEOIP_COUNTRY_CODES); $i++)
{
 if(($i/2) == ceil($i/2)) $color = "#E0E0E0";
 else $color = "#FFFFFF";
 $txt = <<<TXT
	<tr style='background: {$color}'>
		<td id='c{$i}'>{$GEOIP_COUNTRY_CODES[$i]}</td>
		<td>{$GEOIP_COUNTRY_NAMES[$i]}</td>
		<td><span onclick='addc({$i})'
			style='cursor: pointer; padding: 1px; background: #DBF7F9; font-size: 10px; border: 1px solid #B2B2B2'>ADD</span>&nbsp;<span
			onclick='remc({$i})'
			style='cursor: pointer; padding: 1px; background: #FEDC9A; font-size: 10px; border: 1px solid #B2B2B2'>REM</span></td>
	</tr>
TXT;
  echo $txt;
}
?>
</table>
<?php

?>