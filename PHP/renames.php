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

$sid=@rr('ssid');
$action=@rr('action');
$nvalue=@rr('new_value');
$z=@rr('z');

if(empty($action) || $action!="save")
{
 $qu="SELECT * FROM `schems` WHERE `id`=$sid";
 $result=mysql_query($qu);
 $line=mysql_fetch_array($result);
 $s_name=$line['name'];
 if(md5($s_name) != $z)
 {
  echo "<h1>Forbidden!</h1>";
  exit;
 }
?>
<h1>Schema ID: <? $sid ?></h1>
<form action="renames.php" method="POST">
<input type="hidden" name="action" value="save">
<input type="hidden" name="ssid" value="<?php echo $sid; ?>">
<b>Name:</b><input type="text" name="new_value" value="<?php echo $s_name ?>" size=30><br><br>
<input type="submit" value="Save">
</form>
<?php
}

if($action == "save")
{
 $qu="UPDATE `schems` SET `name` = '$nvalue' WHERE `id`=$sid";
 $result=mysql_query($qu);
?>
<script language="JavaScript">
  window.opener.location.href="<?= $scripturl ?>index.php?sid=<?= $sid ?>";
  self.close();
</script>
<?php
}
?>